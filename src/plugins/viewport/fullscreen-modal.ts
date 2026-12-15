import { Modal, type App } from "obsidian";
import { getDiagramCapabilities } from "../../core/capabilities.ts";
import { parseFlowchartGraph } from "../../core/graph-topology.ts";
import type { DiagramContext, InteractionMode, XMermaidSettings } from "../../core/types.ts";
import { getMessages } from "../../i18n/index.ts";
import { createUiIcon } from "../../ui/icons.ts";
import { InteractionPlugin } from "../interaction/interaction-plugin.ts";
import { resolveEffectiveMotionEnabled } from "../motion/motion-plugin.ts";
import { stripLayoutStyleProperties } from "../theme/sequence-layout.ts";
import { calculateFullscreenFit, computeHorizontalWheelPan } from "./layout-math.ts";

const MIN_FULLSCREEN_ZOOM = 0.15;
const MAX_FULLSCREEN_ZOOM = 4.0;

const FS_CHROME_SELECTOR =
  ".xmr-selection-bar, .xmr-fs-dock, .xmr-fs-header-pill, .xmr-fs-close-btn";

function clampFullscreenZoom(value: number): number {
  return Math.max(MIN_FULLSCREEN_ZOOM, Math.min(MAX_FULLSCREEN_ZOOM, Number(value.toFixed(4))));
}

function formatDiagramMeta(ctx: DiagramContext): string {
  const fs = getMessages(ctx.settings.uiLanguage).fullscreen;
  if (ctx.diagramType === "flowchart" && ctx.source.trim().length > 0) {
    const graph = parseFlowchartGraph(ctx.source);
    if (graph.nodes.size > 0) {
      return fs.meta(graph.nodes.size, graph.edges.length);
    }
  }
  return ctx.diagramType.toUpperCase();
}

export class FullscreenDiagramModal extends Modal {
  private readonly ctx: DiagramContext;
  private zoom = 1;
  private panX = 24;
  private panY = 24;
  private userAdjusted = false;
  private hasPanned = false;
  private fitRetries = 0;
  private fitRaf: number | null = null;
  private animTimer: number | null = null;
  private resizeObserver: ResizeObserver | null = null;

  private shellEl: HTMLElement | null = null;
  private stageEl: HTMLElement | null = null;
  private canvasEl: HTMLElement | null = null;
  private zoomBtn: HTMLButtonElement | null = null;
  private flowBtn: HTMLButtonElement | null = null;
  private focusBtn: HTMLButtonElement | null = null;
  private lastFocusedEl: Element | null = null;

  private fsInteraction: InteractionPlugin | null = null;
  private fsCtx: DiagramContext | null = null;
  private fsCleanups: Array<() => void> = [];
  private onParentSettingsChanged: (() => void) | null = null;
  private onWindowKeyDown: ((evt: KeyboardEvent) => void) | null = null;

  constructor(app: App, ctx: DiagramContext) {
    super(app);
    this.ctx = ctx;
  }

  onOpen(): void {
    this.ctx.setInteractionMode("fullscreen");
    this.modalEl.addClass("xmr-fullscreen-modal");
    const { contentEl } = this;
    contentEl.empty();

    const shell = contentEl.createDiv({ cls: "xmr-fullscreen-shell" });
    this.shellEl = shell;

    // Copy plugin and Pele theme variables cleanly without breakout layout offsets
    const cssVars: Record<string, string> = {};
    const peleVars: Record<string, string> = {};
    for (let i = 0; i < this.ctx.hostEl.style.length; i++) {
      const prop = this.ctx.hostEl.style[i];
      if (prop.startsWith("--xmr-") || prop.startsWith("--pele-")) {
        const value = this.ctx.hostEl.style.getPropertyValue(prop);
        cssVars[prop] = value;
        if (prop.startsWith("--pele-")) {
          peleVars[prop] = value;
        }
      }
    }
    shell.setCssProps(cssVars);
    if (this.ctx.hostEl.dataset.xmrPattern) {
      shell.dataset.xmrPattern = this.ctx.hostEl.dataset.xmrPattern;
    }
    if (this.ctx.hostEl.dataset.xmrShadow) {
      shell.dataset.xmrShadow = this.ctx.hostEl.dataset.xmrShadow;
    }
    if (this.ctx.hostEl.dataset.xmrPreset) {
      shell.dataset.xmrPreset = this.ctx.hostEl.dataset.xmrPreset;
    }
    if (this.ctx.hostEl.dataset.xmrColorMode) {
      shell.dataset.xmrColorMode = this.ctx.hostEl.dataset.xmrColorMode;
    }
    shell.dataset.xmrDiagramType = this.ctx.diagramType;
    if (this.ctx.hostEl.classList.contains("xmr-theme-enabled")) {
      shell.classList.add("xmr-theme-enabled");
    }

    const syncMotionClasses = (enabled: boolean): void => {
      shell.classList.toggle("xmr-motion-on", enabled);
      shell.classList.toggle("xmr-motion-active", enabled);
      shell.dataset.xmrMotion = enabled ? "on" : "off";
      if (this.flowBtn) {
        const tb = getMessages(this.ctx.settings.uiLanguage).toolbar;
        const label = enabled ? tb.flowOn : tb.flowOff;
        this.flowBtn.classList.toggle("is-active", enabled);
        this.flowBtn.title = label;
        this.flowBtn.setAttribute("aria-label", label);
        this.flowBtn.setAttribute("aria-pressed", String(enabled));
      }
    };

    const syncFocusButton = (): void => {
      if (this.focusBtn) {
        const active = Boolean(this.ctx.settings.focusCenterMode);
        const tb = getMessages(this.ctx.settings.uiLanguage).toolbar;
        const label = active ? tb.focusCenterOn : tb.focusCenterOff;
        this.focusBtn.classList.toggle("is-active", active);
        this.focusBtn.title = label;
        this.focusBtn.setAttribute("aria-label", label);
        this.focusBtn.setAttribute("aria-pressed", String(active));
      }
    };

    // 1. Full-bleed stage + cloned SVG
    const stageEl = shell.createDiv({ cls: "xmr-fullscreen-stage" });
    this.stageEl = stageEl;
    const canvasEl = stageEl.createDiv({ cls: "xmr-canvas" });
    canvasEl.setCssProps({
      width: `${this.ctx.metrics.width}px`,
      height: `${this.ctx.metrics.height}px`
    });
    this.canvasEl = canvasEl;
    const mermaidWrap = canvasEl.createDiv({ cls: "mermaid" });
    mermaidWrap.setCssProps(peleVars);

    const clonedSvg = this.ctx.svgEl.cloneNode(true) as SVGSVGElement;
    const origSvgStyle = clonedSvg.getAttribute("style") ?? "";
    const cleanedSvgStyle = stripLayoutStyleProperties(origSvgStyle);
    if (cleanedSvgStyle) {
      clonedSvg.setAttribute("style", cleanedSvgStyle);
    } else {
      clonedSvg.removeAttribute("style");
    }
    clonedSvg.setAttribute("width", String(this.ctx.metrics.width));
    clonedSvg.setAttribute("height", String(this.ctx.metrics.height));
    clonedSvg.classList.add("xmr-svg-canvas");
    clonedSvg.setCssProps({
      ...peleVars,
      width: `${this.ctx.metrics.width}px`,
      height: `${this.ctx.metrics.height}px`,
      "--xmr-svg-width": `${this.ctx.metrics.width}px`,
      "--xmr-svg-height": `${this.ctx.metrics.height}px`
    });
    clonedSvg.classList.remove("xmr-focus-active");
    clonedSvg
      .querySelectorAll(
        ".xmr-node-hover, .xmr-node-pressed, .xmr-node-pending, .xmr-hover-upstream, .xmr-hover-downstream, .xmr-hover-both, .xmr-edge-hover, .xmr-endpoint-hover, .xmr-focus-self, .xmr-focus-upstream, .xmr-focus-downstream, .xmr-focus-both, .xmr-focus-member, .xmr-focus-internal, .xmr-focus-cross, .xmr-focus-dimmed, .xmr-focus-edge-label, .xmr-edge-flowing"
      )
      .forEach((el) => {
        el.classList.remove(
          "xmr-node-hover",
          "xmr-node-pressed",
          "xmr-node-pending",
          "xmr-hover-upstream",
          "xmr-hover-downstream",
          "xmr-hover-both",
          "xmr-edge-hover",
          "xmr-endpoint-hover",
          "xmr-focus-self",
          "xmr-focus-upstream",
          "xmr-focus-downstream",
          "xmr-focus-both",
          "xmr-focus-member",
          "xmr-focus-internal",
          "xmr-focus-cross",
          "xmr-focus-dimmed",
          "xmr-focus-edge-label",
          "xmr-edge-flowing"
        );
      });
    clonedSvg.querySelectorAll(".xmr-edge-hit-target").forEach((el) => el.remove());
    mermaidWrap.appendChild(clonedSvg);

    const msgs = getMessages(this.ctx.settings.uiLanguage);

    // 2. Top-left floating header pill
    const headerPill = shell.createDiv({ cls: "xmr-fs-header-pill" });
    const titleEl = headerPill.createSpan({ cls: "xmr-fs-title" });
    titleEl.setText(this.ctx.resolvedStyle?.presetName ?? msgs.fullscreen.fallbackTitle);
    const metaEl = headerPill.createSpan({ cls: "xmr-fs-meta" });
    metaEl.setText(formatDiagramMeta(this.ctx));

    // 3. Top-right floating close button
    const closeBtn = shell.createEl("button", { cls: "xmr-fs-close-btn" });
    closeBtn.type = "button";
    closeBtn.appendChild(createUiIcon("close", 14));
    closeBtn.title = msgs.fullscreen.closeTitle;
    closeBtn.setAttribute("aria-label", msgs.fullscreen.closeAria);
    closeBtn.addEventListener("click", () => this.close());

    // 4. Bottom-center floating dock
    const dock = shell.createDiv({ cls: "xmr-fs-dock" });
    const caps = getDiagramCapabilities(this.ctx.diagramType);
    syncMotionClasses(resolveEffectiveMotionEnabled(this.ctx));

    if (caps.supportsFlowMotion || caps.supportsFocusCenter) {
      const modeGroup = dock.createDiv({ cls: "xmr-fs-group" });

      if (caps.supportsFlowMotion) {
        const flowBtn = modeGroup.createEl("button", { cls: "xmr-toolbar-btn xmr-btn-icon-only" });
        flowBtn.type = "button";
        flowBtn.appendChild(createUiIcon("flow", 14));
        this.flowBtn = flowBtn;
        syncMotionClasses(resolveEffectiveMotionEnabled(this.ctx));
        flowBtn.addEventListener("click", (evt) => {
          evt.stopPropagation();
          const nextEnabled = !resolveEffectiveMotionEnabled(this.ctx);
          const nextMode = nextEnabled ? "all" : "off";
          this.ctx.motionOverride = nextMode;
          this.ctx.savePersistedState({
            motionOverride: nextEnabled,
            motionModeOverride: nextMode
          });
          syncMotionClasses(nextEnabled);
          this.ctx.hostEl.dispatchEvent(new CustomEvent("xmr:settings-changed"));
        });
      }

      if (caps.supportsFocusCenter) {
        const focusBtn = modeGroup.createEl("button", { cls: "xmr-toolbar-btn xmr-btn-icon-only" });
        focusBtn.type = "button";
        focusBtn.appendChild(createUiIcon("center", 14));
        this.focusBtn = focusBtn;
        syncFocusButton();
        focusBtn.addEventListener("click", (evt) => {
          evt.stopPropagation();
          const next = !this.ctx.settings.focusCenterMode;
          this.ctx.setGlobalSetting("focusCenterMode", next);
          syncFocusButton();
          const activeTarget = this.lastFocusedEl?.isConnected
            ? this.lastFocusedEl
            : shell.querySelector(".xmr-focus-self");
          if (next && activeTarget && shell.classList.contains("xmr-has-selection")) {
            shell.dispatchEvent(
              new CustomEvent("xmr:focus-element", {
                detail: { element: activeTarget, forceCenter: true }
              })
            );
          }
        });
      }

      dock.createDiv({ cls: "xmr-fs-divider" });
    }

    const zoomGroup = dock.createDiv({ cls: "xmr-fs-group" });
    const zoomOutBtn = zoomGroup.createEl("button", { cls: "xmr-toolbar-btn xmr-btn-icon-only" });
    zoomOutBtn.type = "button";
    zoomOutBtn.appendChild(createUiIcon("zoom-out", 14));
    zoomOutBtn.title = msgs.fullscreen.zoomOutTitle;
    zoomOutBtn.setAttribute("aria-label", msgs.toolbar.zoomOut);

    const zoomBtn = zoomGroup.createEl("button", {
      cls: "xmr-toolbar-btn xmr-zoom-readout",
      text: "100%"
    });
    zoomBtn.type = "button";
    zoomBtn.title = msgs.fullscreen.reset100Title;
    zoomBtn.setAttribute("aria-label", msgs.toolbar.resetZoom);
    this.zoomBtn = zoomBtn;

    const zoomInBtn = zoomGroup.createEl("button", { cls: "xmr-toolbar-btn xmr-btn-icon-only" });
    zoomInBtn.type = "button";
    zoomInBtn.appendChild(createUiIcon("zoom-in", 14));
    zoomInBtn.title = msgs.fullscreen.zoomInTitle;
    zoomInBtn.setAttribute("aria-label", msgs.toolbar.zoomIn);

    const fitBtn = zoomGroup.createEl("button", { cls: "xmr-toolbar-btn xmr-btn-icon-only" });
    fitBtn.type = "button";
    fitBtn.appendChild(createUiIcon("fit", 14));
    fitBtn.title = msgs.fullscreen.fitTitle;
    fitBtn.setAttribute("aria-label", msgs.toolbar.fitDiagram);

    // 5. Bottom-left subtle shortcut hint
    const hintEl = shell.createDiv({ cls: "xmr-fs-hint" });
    hintEl.setText(msgs.fullscreen.hint);

    // Helper functions for viewport transforms
    const fitModal = (): void => {
      if (!this.stageEl) return;
      const stageW = this.stageEl.clientWidth;
      const stageH = this.stageEl.clientHeight;
      if (stageW < 100 || stageH < 100) {
        if (this.fitRetries < 6 && this.fitRaf === null) {
          this.fitRetries += 1;
          this.fitRaf = window.requestAnimationFrame(() => {
            this.fitRaf = null;
            fitModal();
          });
        }
        return;
      }
      this.fitRetries = 0;
      const fit = calculateFullscreenFit({
        svgWidth: this.ctx.metrics.width,
        svgHeight: this.ctx.metrics.height,
        stageWidth: stageW,
        stageHeight: stageH
      });
      this.zoom = fit.zoom;
      this.panX = fit.panX;
      this.panY = fit.panY;
      this.userAdjusted = false;
      this.hasPanned = false;
      this.applyTransform();
    };

    const resetTo100 = (): void => {
      if (!this.stageEl) return;
      this.userAdjusted = true;
      this.hasPanned = false;
      this.animateNextTransform();
      this.zoom = 1;
      this.panX = Math.round((this.stageEl.clientWidth - this.ctx.metrics.width) / 2);
      this.panY = Math.round((this.stageEl.clientHeight - this.ctx.metrics.height) / 2);
      this.applyTransform();
    };

    const centerElement = (el: Element, forceCenter: boolean): void => {
      if (!this.stageEl || !el.isConnected) return;
      const stageRect = this.stageEl.getBoundingClientRect();
      const elRect = el.getBoundingClientRect();
      if (stageRect.width <= 0 || stageRect.height <= 0 || elRect.width <= 0) return;

      let deltaX = 0;
      let deltaY = 0;

      if (forceCenter) {
        const stageCx = stageRect.left + stageRect.width / 2;
        const stageCy = stageRect.top + stageRect.height / 2;
        const elCx = elRect.left + elRect.width / 2;
        const elCy = elRect.top + elRect.height / 2;
        deltaX = stageCx - elCx;
        deltaY = stageCy - elCy;
      } else {
        const sidePad = 28;
        const topPad = 68;
        const bottomPad = 76;

        if (elRect.left < stageRect.left + sidePad) {
          deltaX = stageRect.left + sidePad - elRect.left;
        } else if (elRect.right > stageRect.right - sidePad) {
          deltaX = stageRect.right - sidePad - elRect.right;
        }

        if (elRect.top < stageRect.top + topPad) {
          deltaY = stageRect.top + topPad - elRect.top;
        } else if (elRect.bottom > stageRect.bottom - bottomPad) {
          deltaY = stageRect.bottom - bottomPad - elRect.bottom;
        }
      }

      if (Math.abs(deltaX) < 2 && Math.abs(deltaY) < 2) return;
      this.userAdjusted = true;
      this.hasPanned = true;
      this.panX += deltaX;
      this.panY += deltaY;
      this.animateNextTransform();
      this.applyTransform();
    };

    zoomOutBtn.addEventListener("click", () => {
      this.userAdjusted = true;
      this.animateNextTransform();
      this.zoomAtCenter(this.zoom / 1.2);
    });
    zoomInBtn.addEventListener("click", () => {
      this.userAdjusted = true;
      this.animateNextTransform();
      this.zoomAtCenter(this.zoom * 1.2);
    });
    zoomBtn.addEventListener("click", resetTo100);
    fitBtn.addEventListener("click", () => {
      this.animateNextTransform();
      fitModal();
    });

    // 6. Mount read-only InteractionPlugin onto the cloned diagram context
    let fsMode: InteractionMode = "idle";
    const fsPluginState = new Map<string, unknown>();
    this.fsCleanups = [];
    const parentCtx = this.ctx;

    const fsCtx: DiagramContext = {
      id: `${parentCtx.id}-fs`,
      persistenceKey: parentCtx.persistenceKey,
      viewMode: parentCtx.viewMode,
      breakoutEl: shell,
      hostEl: shell,
      toolbarEl: dock,
      stageEl,
      canvasEl,
      mermaidEl: mermaidWrap,
      svgEl: clonedSvg,
      source: parentCtx.source,
      diagramType: parentCtx.diagramType,
      metrics: parentCtx.metrics,
      colorMode: parentCtx.colorMode,
      presetOverrideId: parentCtx.presetOverrideId,
      get motionOverride() {
        return parentCtx.motionOverride;
      },
      set motionOverride(value) {
        parentCtx.motionOverride = value;
      },
      resolvedStyle: parentCtx.resolvedStyle,
      get settings() {
        return parentCtx.settings;
      },
      locator: parentCtx.locator,
      getInteractionMode() {
        return fsMode;
      },
      setInteractionMode(mode: InteractionMode) {
        fsMode = mode;
        shell.dataset.xmrMode = mode;
      },
      registerToolbarItem() {
        // Read-only fullscreen uses the floating bottom dock
      },
      addCleanup: (cleanup: () => void) => {
        this.fsCleanups.push(cleanup);
      },
      requestRefresh() {
        // No-op in fullscreen preview
      },
      getPluginState<T>(key: string): T | undefined {
        return fsPluginState.get(key) as T | undefined;
      },
      setPluginState<T>(key: string, value: T): void {
        fsPluginState.set(key, value);
      },
      getPersistedState() {
        return parentCtx.getPersistedState();
      },
      savePersistedState(patch) {
        parentCtx.savePersistedState(patch);
      },
      migratePersistedState(nextSource: string) {
        parentCtx.migratePersistedState(nextSource);
      },
      requestInlineEdit() {
        // Inline editing is disabled in fullscreen mode
      },
      setGlobalSetting<K extends keyof XMermaidSettings>(
        key: K,
        value: XMermaidSettings[K],
        options?: { refresh?: boolean }
      ) {
        parentCtx.setGlobalSetting(key, value, options);
      }
    };

    const fsInteraction = new InteractionPlugin({ readOnly: true });
    this.fsInteraction = fsInteraction;
    this.fsCtx = fsCtx;
    fsInteraction.onInteract(fsCtx);

    const onFocusElement = (evt: Event): void => {
      const custom = evt as CustomEvent<{ element?: Element; forceCenter?: boolean }>;
      const el = custom.detail?.element;
      if (!el || !el.isConnected) return;
      this.lastFocusedEl = el;
      centerElement(el, Boolean(custom.detail?.forceCenter));
    };
    const onClearFocus = (): void => {
      this.lastFocusedEl = null;
    };
    shell.addEventListener("xmr:focus-element", onFocusElement);
    shell.addEventListener("xmr:clear-focus", onClearFocus);
    this.fsCleanups.push(() => {
      shell.removeEventListener("xmr:focus-element", onFocusElement);
      shell.removeEventListener("xmr:clear-focus", onClearFocus);
    });

    const syncSettings = (): void => {
      syncMotionClasses(resolveEffectiveMotionEnabled(this.ctx));
      syncFocusButton();
      shell.dispatchEvent(new CustomEvent("xmr:settings-changed"));
    };
    this.onParentSettingsChanged = syncSettings;
    this.ctx.hostEl.addEventListener("xmr:settings-changed", syncSettings);

    // 7. Drag-vs-click separation: defer setPointerCapture until pointer moves > 4px
    let pointerDown = false;
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let originX = 0;
    let originY = 0;

    stageEl.addEventListener("pointerdown", (evt) => {
      if (evt.button !== 0) return;
      const target = evt.target as Element | null;
      if (target?.closest(FS_CHROME_SELECTOR)) return;
      this.cancelAnimateTransform();
      pointerDown = true;
      dragging = false;
      startX = evt.clientX;
      startY = evt.clientY;
      originX = this.panX;
      originY = this.panY;
    });

    stageEl.addEventListener("pointermove", (evt) => {
      if (!pointerDown) return;
      const dx = evt.clientX - startX;
      const dy = evt.clientY - startY;
      if (!dragging && Math.hypot(dx, dy) > 4) {
        dragging = true;
        fsMode = "panning";
        shell.dataset.xmrMode = "panning";
        stageEl.classList.add("is-panning");
        try {
          stageEl.setPointerCapture(evt.pointerId);
        } catch {
          // ignore
        }
      }
      if (dragging) {
        this.userAdjusted = true;
        this.hasPanned = true;
        this.panX = originX + dx;
        this.panY = originY + dy;
        this.applyTransform();
      }
    });

    const endDrag = (evt: PointerEvent): void => {
      if (!pointerDown) return;
      pointerDown = false;
      if (dragging) {
        dragging = false;
        fsMode = "idle";
        shell.dataset.xmrMode = "idle";
        stageEl.classList.remove("is-panning");
        try {
          stageEl.releasePointerCapture(evt.pointerId);
        } catch {
          // ignore
        }
      }
    };
    stageEl.addEventListener("pointerup", endDrag);
    stageEl.addEventListener("pointercancel", endDrag);

    // 8. Smart double-click: center node or toggle Fit / 100% on canvas
    stageEl.addEventListener("dblclick", (evt) => {
      const target = evt.target as Element | null;
      if (target?.closest(FS_CHROME_SELECTOR)) return;
      evt.preventDefault();
      const nodeEl = target?.closest(".pele-node, .node");
      if (nodeEl && clonedSvg.contains(nodeEl)) {
        centerElement(nodeEl, true);
        return;
      }
      this.animateNextTransform();
      if (Math.abs(this.zoom - 1) > 0.04) {
        resetTo100();
      } else {
        fitModal();
      }
    });

    // 9. Smooth trackpad horizontal pan + wheel zoom
    stageEl.addEventListener(
      "wheel",
      (evt) => {
        evt.preventDefault();
        this.cancelAnimateTransform();

        if (!evt.ctrlKey && !evt.metaKey && (evt.shiftKey || Math.abs(evt.deltaX) > Math.abs(evt.deltaY) * 1.1)) {
          const horiz = computeHorizontalWheelPan({
            deltaX: evt.deltaX,
            deltaY: evt.deltaY,
            deltaMode: evt.deltaMode,
            shiftKey: evt.shiftKey,
            ctrlKey: evt.ctrlKey,
            metaKey: evt.metaKey,
            panX: this.panX,
            scaledWidth: this.ctx.metrics.width * this.zoom,
            stageWidth: stageEl.clientWidth,
            paddingPx: 32
          });
          if (horiz.handled) {
            this.userAdjusted = true;
            this.hasPanned = true;
            this.panX = horiz.nextPanX;
            this.applyTransform();
            return;
          }
        }

        const rect = stageEl.getBoundingClientRect();
        const clampedDelta = Math.max(-120, Math.min(120, evt.deltaY));
        const factor = Math.exp(-clampedDelta * (evt.ctrlKey ? 0.008 : 0.0016));
        const nextZoom = clampFullscreenZoom(this.zoom * factor);
        const scaledW = this.ctx.metrics.width * nextZoom;
        const scaledH = this.ctx.metrics.height * nextZoom;
        this.userAdjusted = true;
        if (!this.hasPanned && nextZoom < this.zoom && scaledW <= rect.width && scaledH <= rect.height) {
          this.panX = Math.round((rect.width - scaledW) / 2);
          this.panY = Math.round((rect.height - scaledH) / 2);
        } else {
          if (nextZoom > this.zoom) {
            this.hasPanned = true;
          }
          const cursorX = evt.clientX - rect.left;
          const cursorY = evt.clientY - rect.top;
          const ratio = nextZoom / this.zoom;
          this.panX = cursorX - (cursorX - this.panX) * ratio;
          this.panY = cursorY - (cursorY - this.panY) * ratio;
        }
        this.zoom = nextZoom;
        this.applyTransform();
      },
      { passive: false }
    );

    // 10. Two-stage Escape + view shortcuts
    this.scope.register([], "Escape", () => {
      if (shell.classList.contains("xmr-has-selection")) {
        shell.dispatchEvent(new CustomEvent("xmr:clear-focus"));
        return false;
      }
      this.close();
      return false;
    });

    const onKeyDown = (evt: KeyboardEvent): void => {
      if (evt.metaKey || evt.ctrlKey || evt.altKey) return;
      const activeTag = (document.activeElement as HTMLElement | null)?.tagName;
      if (
        activeTag === "INPUT" ||
        activeTag === "TEXTAREA" ||
        (document.activeElement as HTMLElement | null)?.isContentEditable
      ) {
        return;
      }
      if (evt.key === "+" || evt.key === "=") {
        evt.preventDefault();
        this.userAdjusted = true;
        this.animateNextTransform();
        this.zoomAtCenter(this.zoom * 1.2);
      } else if (evt.key === "-" || evt.key === "_") {
        evt.preventDefault();
        this.userAdjusted = true;
        this.animateNextTransform();
        this.zoomAtCenter(this.zoom / 1.2);
      } else if (evt.key === "0") {
        evt.preventDefault();
        resetTo100();
      } else if (evt.key === "f" || evt.key === "F") {
        evt.preventDefault();
        this.animateNextTransform();
        fitModal();
      }
    };
    this.onWindowKeyDown = onKeyDown;
    window.addEventListener("keydown", onKeyDown);

    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => {
        if (!this.userAdjusted && this.stageEl?.isConnected) {
          fitModal();
        }
      });
      this.resizeObserver.observe(stageEl);
    }

    this.fitRaf = window.requestAnimationFrame(() => {
      this.fitRaf = null;
      fitModal();
    });
  }

  onClose(): void {
    this.cancelAnimateTransform();
    if (this.fitRaf !== null) {
      window.cancelAnimationFrame(this.fitRaf);
      this.fitRaf = null;
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    if (this.onParentSettingsChanged) {
      this.ctx.hostEl.removeEventListener("xmr:settings-changed", this.onParentSettingsChanged);
      this.onParentSettingsChanged = null;
    }
    if (this.onWindowKeyDown) {
      window.removeEventListener("keydown", this.onWindowKeyDown);
      this.onWindowKeyDown = null;
    }

    for (let i = this.fsCleanups.length - 1; i >= 0; i--) {
      try {
        this.fsCleanups[i]();
      } catch {
        // ignore cleanup failure
      }
    }
    this.fsCleanups = [];

    if (this.fsInteraction && this.fsCtx) {
      this.fsInteraction.onDestroy(this.fsCtx);
    }
    this.fsInteraction = null;
    this.fsCtx = null;
    this.shellEl = null;
    this.stageEl = null;
    this.canvasEl = null;
    this.zoomBtn = null;
    this.flowBtn = null;
    this.focusBtn = null;
    this.lastFocusedEl = null;

    this.contentEl.empty();
    this.ctx.setInteractionMode("idle");
  }

  private animateNextTransform(): void {
    if (!this.canvasEl) return;
    if (this.animTimer !== null) window.clearTimeout(this.animTimer);
    this.canvasEl.classList.add("is-animating");
    this.animTimer = window.setTimeout(() => {
      this.animTimer = null;
      this.canvasEl?.classList.remove("is-animating");
      this.shellEl?.dispatchEvent(new CustomEvent("xmr:viewport-transform"));
    }, 190);
  }

  private cancelAnimateTransform(): void {
    if (this.animTimer !== null) {
      window.clearTimeout(this.animTimer);
      this.animTimer = null;
    }
    this.canvasEl?.classList.remove("is-animating");
  }

  private zoomAtCenter(next: number): void {
    if (!this.stageEl) return;
    const stageW = this.stageEl.clientWidth;
    const stageH = this.stageEl.clientHeight;
    const nextZoom = clampFullscreenZoom(next);
    if (!this.hasPanned) {
      this.panX = Math.round((stageW - this.ctx.metrics.width * nextZoom) / 2);
      this.panY = Math.round((stageH - this.ctx.metrics.height * nextZoom) / 2);
    } else {
      const cx = stageW / 2;
      const cy = stageH / 2;
      const ratio = nextZoom / this.zoom;
      this.panX = cx - (cx - this.panX) * ratio;
      this.panY = cy - (cy - this.panY) * ratio;
    }
    this.zoom = nextZoom;
    this.applyTransform();
  }

  private applyTransform(): void {
    if (this.canvasEl) {
      this.canvasEl.setCssProps({
        transform: `translate(${Math.round(this.panX)}px, ${Math.round(this.panY)}px) scale(${this.zoom})`
      });
    }
    if (this.zoomBtn) {
      this.zoomBtn.textContent = `${Math.round(this.zoom * 100)}%`;
    }
    this.shellEl?.dispatchEvent(new CustomEvent("xmr:viewport-transform"));
  }
}
