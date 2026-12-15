import type { App } from "obsidian";
import type { DiagramContext, DiagramPlugin } from "../../core/types.ts";
import { getMessages } from "../../i18n/index.ts";
import { createUiIcon } from "../../ui/icons.ts";
import { FullscreenDiagramModal } from "./fullscreen-modal.ts";
import { stripLayoutStyleProperties } from "../theme/sequence-layout.ts";
import {
  calculateStageFit,
  calculateViewportLayout,
  computeHorizontalWheelPan,
  computePeleLayoutMinWidth,
  type ViewportCalcResult
} from "./layout-math.ts";

interface ViewportState {
  zoom: number;
  panX: number;
  panY: number;
  appliedOffsetLeft: number;
  userAdjusted: boolean;
  hasPanned: boolean;
  wheelZoomActive: boolean;
  lastLayout: ViewportCalcResult | null;
  zoomLabelEl: HTMLButtonElement | null;
  layoutRetries: number;
  layoutRetryRaf: number | null;
  animTimer: number | null;
}

const STATE_KEY = "viewport:state";
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4.0;

function clampZoom(value: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number(value.toFixed(4))));
}

function findScrollContainer(el: HTMLElement): HTMLElement {
  return (
    el.closest<HTMLElement>(".markdown-preview-view, .cm-scroller") ??
    el.parentElement ??
    document.body
  );
}

export class ViewportPlugin implements DiagramPlugin {
  readonly id = "viewport";
  readonly name = "Breakout viewport and pan/zoom";
  readonly description =
    "Breaks wide diagrams out of narrow text columns with minimum height protection, pan/zoom, and fullscreen.";

  private readonly app: App;

  constructor(app: App) {
    this.app = app;
  }

  onLayout(ctx: DiagramContext): void {
    const state = this.ensureState(ctx);
    const viewBoxAttr = ctx.svgEl.getAttribute("viewBox");
    if (viewBoxAttr) {
      const parts = viewBoxAttr
        .trim()
        .split(/[\s,]+/)
        .map((n) => Number.parseFloat(n));
      if (
        parts.length === 4 &&
        parts.every((n) => Number.isFinite(n)) &&
        parts[2] > 0 &&
        parts[3] > 0 &&
        (Math.abs(parts[2] - ctx.metrics.width) > 1 ||
          Math.abs(parts[3] - ctx.metrics.height) > 1)
      ) {
        ctx.metrics = {
          viewBoxMinX: parts[0],
          viewBoxMinY: parts[1],
          width: parts[2],
          height: parts[3]
        };
      }
    }

    const computed = this.computeLayout(ctx);
    if (!computed) {
      if (state.layoutRetries < 6 && state.layoutRetryRaf === null) {
        state.layoutRetries++;
        state.layoutRetryRaf = window.requestAnimationFrame(() => {
          state.layoutRetryRaf = null;
          if (ctx.hostEl.isConnected) {
            this.onLayout(ctx);
          }
        });
      }
      return;
    }

    const { layout, paneContentLeft, paneWidth } = computed;
    state.layoutRetries = 0;
    state.lastLayout = layout;

    ctx.breakoutEl.classList.add("xmr-breakout-active");
    ctx.breakoutEl.setCssProps({
      "--xmr-breakout-width": `${layout.shellWidth}px`
    });
    const peleLayoutWidth = computePeleLayoutMinWidth(layout.shellWidth, ctx.metrics.width);
    ctx.hostEl.setCssProps({
      "--xmr-pele-layout-width": `${peleLayoutWidth}px`
    });
    if (ctx.settings.breakoutEnabled) {
      const breakoutRect = ctx.breakoutEl.getBoundingClientRect();
      const targetLeft = Math.max(
        paneContentLeft + 24,
        paneContentLeft + (paneWidth - layout.shellWidth) / 2
      );
      const exactOffset =
        breakoutRect.width > 0
          ? Math.round(targetLeft - (breakoutRect.left - state.appliedOffsetLeft)) || 0
          : layout.offsetLeft;
      ctx.breakoutEl.setCssProps({
        "--xmr-breakout-offset": `${exactOffset}px`
      });
      state.appliedOffsetLeft = exactOffset;
    } else {
      ctx.breakoutEl.setCssProps({
        "--xmr-breakout-offset": "0px"
      });
      state.appliedOffsetLeft = 0;
    }
    ctx.stageEl.classList.add("xmr-viewport-managed");
    ctx.stageEl.setCssProps({
      height: `${layout.stageHeight}px`
    });
    ctx.canvasEl.setCssProps({
      width: `${ctx.metrics.width}px`,
      height: `${ctx.metrics.height}px`
    });

    const svgStyle = ctx.svgEl.getAttribute("style") ?? "";
    if (/max-width|transform/i.test(svgStyle)) {
      const cleaned = stripLayoutStyleProperties(svgStyle);
      if (cleaned) {
        ctx.svgEl.setAttribute("style", cleaned);
      } else {
        ctx.svgEl.removeAttribute("style");
      }
    }
    ctx.svgEl.setAttribute("width", String(ctx.metrics.width));
    ctx.svgEl.setAttribute("height", String(ctx.metrics.height));
    ctx.svgEl.classList.add("xmr-svg-canvas");
    ctx.svgEl.setCssProps({
      width: `${ctx.metrics.width}px`,
      height: `${ctx.metrics.height}px`,
      "--xmr-svg-width": `${ctx.metrics.width}px`,
      "--xmr-svg-height": `${ctx.metrics.height}px`
    });

    if (!state.userAdjusted) {
      state.zoom = layout.initialScale;
      state.panX = layout.initialPanX;
      state.panY = layout.initialPanY;
    }

    this.applyTransform(ctx, state);
    this.registerToolbar(ctx, state);
  }

  onInteract(ctx: DiagramContext): void {
    const state = this.ensureState(ctx);
    const scrollContainer = findScrollContainer(ctx.hostEl);
    const breakoutParent = ctx.breakoutEl.parentElement;

    let lastPaneWidth = scrollContainer.clientWidth;
    let lastParentWidth = breakoutParent?.getBoundingClientRect().width ?? 0;
    let lastParentLeft = breakoutParent?.getBoundingClientRect().left ?? 0;
    let rafResize: number | null = null;
    const resizeObserver = new ResizeObserver(() => {
      const nextWidth = scrollContainer.clientWidth;
      if (nextWidth < 200) return;
      const parentRect = breakoutParent?.getBoundingClientRect();
      const nextParentWidth = parentRect?.width ?? 0;
      const nextParentLeft = parentRect?.left ?? 0;
      if (
        Math.abs(nextWidth - lastPaneWidth) < 2 &&
        Math.abs(nextParentWidth - lastParentWidth) < 2 &&
        Math.abs(nextParentLeft - lastParentLeft) < 2
      ) {
        return;
      }
      lastPaneWidth = nextWidth;
      lastParentWidth = nextParentWidth;
      lastParentLeft = nextParentLeft;
      if (rafResize !== null) window.cancelAnimationFrame(rafResize);
      this.cancelAnimateTransform(ctx, state);
      rafResize = window.requestAnimationFrame(() => {
        rafResize = null;
        this.onLayout(ctx);
      });
    });
    resizeObserver.observe(scrollContainer);
    if (breakoutParent && breakoutParent !== scrollContainer) {
      resizeObserver.observe(breakoutParent);
    }

    const postMountRaf = window.requestAnimationFrame(() => {
      if (ctx.hostEl.isConnected) {
        this.onLayout(ctx);
      }
    });

    let pointerDown = false;
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let originPanX = 0;
    let originPanY = 0;

    const onPointerDown = (evt: PointerEvent): void => {
      if (evt.button !== 0) return;
      if (ctx.getInteractionMode() === "editing") return;
      const target = evt.target as HTMLElement | null;
      if (target?.closest(".xmr-toolbar, .xmr-inline-editor, .xmr-selection-bar")) return;

      this.cancelAnimateTransform(ctx, state);
      pointerDown = true;
      dragging = false;
      startX = evt.clientX;
      startY = evt.clientY;
      originPanX = state.panX;
      originPanY = state.panY;
    };

    const onPointerMove = (evt: PointerEvent): void => {
      if (!pointerDown || ctx.getInteractionMode() === "editing") return;
      const dx = evt.clientX - startX;
      const dy = evt.clientY - startY;
      if (!dragging && Math.hypot(dx, dy) > 4) {
        dragging = true;
        ctx.setInteractionMode("panning");
        ctx.stageEl.classList.add("is-panning");
        try {
          ctx.stageEl.setPointerCapture(evt.pointerId);
        } catch {
          // ignore
        }
      }
      if (dragging) {
        state.userAdjusted = true;
        state.hasPanned = true;
        state.panX = originPanX + dx;
        state.panY = originPanY + dy;
        this.applyTransform(ctx, state);
        this.persistState(ctx, state);
      }
    };

    const stopDragging = (evt: PointerEvent): void => {
      if (!pointerDown) return;
      pointerDown = false;
      if (dragging) {
        dragging = false;
        ctx.stageEl.classList.remove("is-panning");
        if (ctx.getInteractionMode() === "panning") {
          ctx.setInteractionMode("idle");
        }
        try {
          ctx.stageEl.releasePointerCapture(evt.pointerId);
        } catch {
          // ignore
        }
      }
    };

    const onWheel = (evt: WheelEvent): void => {
      if (ctx.getInteractionMode() === "editing") return;

      const stageWidth = ctx.stageEl.clientWidth || state.lastLayout?.shellWidth || 0;
      if (stageWidth > 0) {
        const horiz = computeHorizontalWheelPan({
          deltaX: evt.deltaX,
          deltaY: evt.deltaY,
          deltaMode: evt.deltaMode,
          shiftKey: evt.shiftKey,
          ctrlKey: evt.ctrlKey,
          metaKey: evt.metaKey,
          panX: state.panX,
          scaledWidth: ctx.metrics.width * state.zoom,
          stageWidth,
          paddingPx: ctx.resolvedStyle?.geometry.canvasPadding ?? 20
        });
        if (horiz.handled) {
          evt.preventDefault();
          evt.stopPropagation();
          this.cancelAnimateTransform(ctx, state);
          state.userAdjusted = true;
          state.hasPanned = true;
          state.panX = horiz.nextPanX;
          this.applyTransform(ctx, state);
          this.persistState(ctx, state);
          return;
        }
      }

      const wheelActive = state.wheelZoomActive || ctx.settings.wheelZoomByDefault;
      if (!evt.ctrlKey && !evt.metaKey && !wheelActive) {
        // Block Pele's native .mermaid wheel zoom while letting the page scroll normally
        evt.stopPropagation();
        return;
      }
      evt.preventDefault();
      evt.stopPropagation();
      this.cancelAnimateTransform(ctx, state);

      const rect = ctx.stageEl.getBoundingClientRect();
      const factor = evt.deltaY < 0 ? 1.1 : 1 / 1.1;
      const nextZoom = clampZoom(state.zoom * factor);
      const scaledW = ctx.metrics.width * nextZoom;
      const scaledH = ctx.metrics.height * nextZoom;

      state.userAdjusted = true;
      if (!state.hasPanned && nextZoom < state.zoom && scaledW <= rect.width && scaledH <= rect.height) {
        state.panX = Math.round((rect.width - scaledW) / 2);
        state.panY = Math.round((rect.height - scaledH) / 2);
      } else {
        if (nextZoom > state.zoom) {
          state.hasPanned = true;
        }
        const cursorX = evt.clientX - rect.left;
        const cursorY = evt.clientY - rect.top;
        const ratio = nextZoom / state.zoom;
        state.panX = cursorX - (cursorX - state.panX) * ratio;
        state.panY = cursorY - (cursorY - state.panY) * ratio;
      }
      state.zoom = nextZoom;
      this.applyTransform(ctx, state);
      this.persistState(ctx, state);
    };

    const onCanvasDblClickCapture = (evt: MouseEvent): void => {
      const target = evt.target as HTMLElement | null;
      if (!target || target.closest(".xmr-toolbar, .xmr-inline-editor, .xmr-selection-bar")) return;
      // Block Pele's native double-click zoom inside .mermaid without interfering with InlineEditPlugin on stageEl
      if (ctx.mermaidEl.contains(target) || target === ctx.canvasEl) {
        evt.preventDefault();
        evt.stopImmediatePropagation();
        evt.stopPropagation();
      }
    };

    const blockNativePointer = (evt: Event): void => {
      const target = evt.target as HTMLElement | null;
      if (!target || target.closest(".xmr-toolbar, .xmr-inline-editor, .xmr-selection-bar")) return;
      if (ctx.mermaidEl.contains(target)) {
        // Stop native Pele drag/zoom listeners without preventing default dblclick generation
        evt.stopPropagation();
      }
    };

    const onFocusElement = (evt: Event): void => {
      const custom = evt as CustomEvent<{ element?: Element; forceCenter?: boolean }>;
      const el = custom.detail?.element;
      if (!el || !el.isConnected) return;

      const stageRect = ctx.stageEl.getBoundingClientRect();
      const elRect = el.getBoundingClientRect();
      if (stageRect.width <= 0 || stageRect.height <= 0 || elRect.width <= 0) return;

      let deltaX = 0;
      let deltaY = 0;

      if (custom.detail?.forceCenter) {
        const stageCx = stageRect.left + stageRect.width / 2;
        const stageCy = stageRect.top + stageRect.height / 2;
        const elCx = elRect.left + elRect.width / 2;
        const elCy = elRect.top + elRect.height / 2;
        deltaX = stageCx - elCx;
        deltaY = stageCy - elCy;
      } else {
        const sidePad = 24;
        const topPad = 54; // leaves room for the floating selection bar above the node
        const bottomPad = 24;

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

      state.userAdjusted = true;
      state.hasPanned = true;
      state.panX += deltaX;
      state.panY += deltaY;
      this.animateNextTransform(ctx, state);
      this.applyTransform(ctx, state);
      this.persistState(ctx, state);
    };

    ctx.stageEl.addEventListener("pointerdown", onPointerDown, { capture: true });
    ctx.stageEl.addEventListener("pointermove", onPointerMove);
    ctx.stageEl.addEventListener("pointerup", stopDragging);
    ctx.stageEl.addEventListener("pointercancel", stopDragging);
    ctx.stageEl.addEventListener("wheel", onWheel, { capture: true, passive: false });
    ctx.canvasEl.addEventListener("dblclick", onCanvasDblClickCapture, { capture: true });
    ctx.canvasEl.addEventListener("pointerdown", blockNativePointer, { capture: true });
    ctx.canvasEl.addEventListener("mousedown", blockNativePointer, { capture: true });
    ctx.hostEl.addEventListener("xmr:focus-element", onFocusElement);

    ctx.addCleanup(() => {
      resizeObserver.disconnect();
      window.cancelAnimationFrame(postMountRaf);
      if (state.layoutRetryRaf !== null) {
        window.cancelAnimationFrame(state.layoutRetryRaf);
        state.layoutRetryRaf = null;
      }
      if (rafResize !== null) window.cancelAnimationFrame(rafResize);
      this.cancelAnimateTransform(ctx, state);
      ctx.stageEl.removeEventListener("pointerdown", onPointerDown, { capture: true });
      ctx.stageEl.removeEventListener("pointermove", onPointerMove);
      ctx.stageEl.removeEventListener("pointerup", stopDragging);
      ctx.stageEl.removeEventListener("pointercancel", stopDragging);
      ctx.stageEl.removeEventListener("wheel", onWheel, { capture: true });
      ctx.canvasEl.removeEventListener("dblclick", onCanvasDblClickCapture, { capture: true });
      ctx.canvasEl.removeEventListener("pointerdown", blockNativePointer, { capture: true });
      ctx.canvasEl.removeEventListener("mousedown", blockNativePointer, { capture: true });
      ctx.hostEl.removeEventListener("xmr:focus-element", onFocusElement);
    });
  }

  onDestroy(ctx: DiagramContext): void {
    const state = ctx.getPluginState<ViewportState>(STATE_KEY);
    if (state) {
      state.appliedOffsetLeft = 0;
    }
    ctx.breakoutEl.classList.remove("xmr-breakout-active");
    ctx.breakoutEl.setCssProps({
      "--xmr-breakout-width": "",
      "--xmr-breakout-offset": ""
    });
    ctx.hostEl.setCssProps({ "--xmr-pele-layout-width": "" });
    ctx.stageEl.setCssProps({ height: "" });
    ctx.stageEl.classList.remove(
      "xmr-viewport-managed",
      "is-pannable",
      "is-panning",
      "has-overflow-left",
      "has-overflow-right"
    );
    delete ctx.hostEl.dataset.xmrWheelLock;
    ctx.canvasEl.classList.remove("is-animating");
    ctx.canvasEl.setCssProps({ width: "", height: "", transform: "" });
    ctx.svgEl.classList.remove("xmr-svg-canvas");
    ctx.svgEl.setCssProps({
      width: "",
      height: "",
      "--xmr-svg-width": "",
      "--xmr-svg-height": ""
    });
  }

  private ensureState(ctx: DiagramContext): ViewportState {
    let state = ctx.getPluginState<ViewportState>(STATE_KEY);
    if (!state) {
      const saved = ctx.getPersistedState()?.viewport;
      state = {
        zoom: saved?.zoom ?? 1,
        panX: saved?.panX ?? 0,
        panY: saved?.panY ?? 0,
        appliedOffsetLeft: 0,
        userAdjusted: saved?.userAdjusted ?? false,
        hasPanned: false,
        wheelZoomActive: saved?.wheelZoomActive ?? ctx.settings.wheelZoomByDefault,
        lastLayout: null,
        zoomLabelEl: null,
        layoutRetries: 0,
        layoutRetryRaf: null,
        animTimer: null
      };
      ctx.setPluginState(STATE_KEY, state);
    }
    return state;
  }

  private persistState(ctx: DiagramContext, state: ViewportState): void {
    ctx.savePersistedState({
      viewport: {
        zoom: state.zoom,
        panX: state.panX,
        panY: state.panY,
        userAdjusted: state.userAdjusted,
        wheelZoomActive: state.wheelZoomActive
      }
    });
  }

  private computeLayout(
    ctx: DiagramContext
  ): { layout: ViewportCalcResult; paneContentLeft: number; paneWidth: number } | null {
    const paneEl = ctx.breakoutEl.closest<HTMLElement>(".markdown-preview-view, .cm-scroller");
    const parentEl = ctx.breakoutEl.parentElement;
    if (!paneEl || !parentEl) {
      return null;
    }

    const paneWidth = paneEl.clientWidth;
    const paneRect = paneEl.getBoundingClientRect();
    const parentRect = parentEl.getBoundingClientRect();

    if (paneWidth < 200 || parentRect.width < 100) {
      return null;
    }

    const paneStyle = window.getComputedStyle(paneEl);
    const paneBorderL = Number.parseFloat(paneStyle.borderLeftWidth) || 0;
    const paneContentLeft = paneRect.left + paneBorderL;

    const parentStyle = window.getComputedStyle(parentEl);
    const padL = Number.parseFloat(parentStyle.paddingLeft) || 0;
    const padR = Number.parseFloat(parentStyle.paddingRight) || 0;
    const borderL = Number.parseFloat(parentStyle.borderLeftWidth) || 0;
    const borderR = Number.parseFloat(parentStyle.borderRightWidth) || 0;
    const parentContentLeft = parentRect.left + borderL + padL;
    const parentContentWidth = parentRect.width - borderL - borderR - padL - padR;

    if (parentContentWidth < 100) {
      return null;
    }

    const paddingPx = ctx.resolvedStyle?.geometry.canvasPadding ?? 20;

    return {
      layout: calculateViewportLayout({
        svgWidth: ctx.metrics.width,
        svgHeight: ctx.metrics.height,
        lineWidth: parentContentWidth,
        paneWidth,
        breakoutEnabled: ctx.settings.breakoutEnabled,
        maxWidthPx: ctx.settings.maxWidthPx,
        minHeightPx: ctx.settings.minHeightPx,
        minScale: ctx.settings.minScale,
        paddingPx,
        paneLeftPx: paneContentLeft,
        parentLeftPx: parentContentLeft
      }),
      paneContentLeft,
      paneWidth
    };
  }

  private animateNextTransform(ctx: DiagramContext, state: ViewportState): void {
    if (state.animTimer !== null) {
      window.clearTimeout(state.animTimer);
    }
    ctx.canvasEl.classList.add("is-animating");
    state.animTimer = window.setTimeout(() => {
      state.animTimer = null;
      ctx.canvasEl.classList.remove("is-animating");
      ctx.hostEl.dispatchEvent(new CustomEvent("xmr:viewport-transform"));
    }, 190);
  }

  private cancelAnimateTransform(ctx: DiagramContext, state: ViewportState): void {
    if (state.animTimer !== null) {
      window.clearTimeout(state.animTimer);
      state.animTimer = null;
    }
    ctx.canvasEl.classList.remove("is-animating");
  }

  private applyTransform(ctx: DiagramContext, state: ViewportState): void {
    ctx.canvasEl.setCssProps({
      transform: `translate(${Math.round(state.panX)}px, ${Math.round(state.panY)}px) scale(${state.zoom})`
    });
    if (state.zoomLabelEl) {
      state.zoomLabelEl.textContent = `${Math.round(state.zoom * 100)}%`;
    }
    const scaledW = ctx.metrics.width * state.zoom;
    const stageW = ctx.stageEl.clientWidth;
    ctx.stageEl.classList.toggle("is-pannable", state.lastLayout?.needsPan || state.userAdjusted);
    ctx.stageEl.classList.toggle("has-overflow-left", stageW > 0 && state.panX < -4);
    ctx.stageEl.classList.toggle("has-overflow-right", stageW > 0 && state.panX + scaledW > stageW + 4);
    ctx.hostEl.dispatchEvent(new CustomEvent("xmr:viewport-transform"));
  }

  private zoomAroundCenter(ctx: DiagramContext, state: ViewportState, nextZoomRaw: number): void {
    const stageW = ctx.stageEl.clientWidth || state.lastLayout?.shellWidth || 640;
    const stageH = ctx.stageEl.clientHeight || state.lastLayout?.stageHeight || 320;
    const nextZoom = clampZoom(nextZoomRaw);
    state.userAdjusted = true;
    if (!state.hasPanned) {
      state.panX = Math.round((stageW - ctx.metrics.width * nextZoom) / 2);
      state.panY = Math.round((stageH - ctx.metrics.height * nextZoom) / 2);
    } else {
      const cx = stageW / 2;
      const cy = stageH / 2;
      const ratio = nextZoom / state.zoom;
      state.panX = cx - (cx - state.panX) * ratio;
      state.panY = cy - (cy - state.panY) * ratio;
    }
    state.zoom = nextZoom;
    this.animateNextTransform(ctx, state);
    this.applyTransform(ctx, state);
    this.persistState(ctx, state);
  }

  private registerToolbar(ctx: DiagramContext, state: ViewportState): void {
    const syncWheelAttr = (): void => {
      const wheelOn = state.wheelZoomActive || ctx.settings.wheelZoomByDefault;
      if (wheelOn) {
        ctx.hostEl.dataset.xmrWheelLock = "true";
      } else {
        delete ctx.hostEl.dataset.xmrWheelLock;
      }
    };
    syncWheelAttr();

    ctx.registerToolbarItem({
      id: "viewport-controls",
      order: 30,
      render: (container) => {
        const tb = getMessages(ctx.settings.uiLanguage).toolbar;
        const group = container.createDiv({ cls: "xmr-toolbar-group" });

        const outBtn = group.createEl("button", {
          cls: "xmr-toolbar-btn xmr-btn-icon-only",
          attr: {
            type: "button",
            title: tb.zoomOut,
            "aria-label": tb.zoomOut
          }
        });
        outBtn.appendChild(createUiIcon("zoom-out"));
        outBtn.addEventListener("click", () => this.zoomAroundCenter(ctx, state, state.zoom / 1.18));

        const resetBtn = group.createEl("button", {
          cls: "xmr-toolbar-btn xmr-zoom-readout",
          text: `${Math.round(state.zoom * 100)}%`,
          attr: {
            type: "button",
            title: tb.resetZoom,
            "aria-label": tb.resetZoom
          }
        });
        resetBtn.addEventListener("click", () => {
          state.userAdjusted = false;
          state.hasPanned = false;
          this.animateNextTransform(ctx, state);
          this.onLayout(ctx);
          this.persistState(ctx, state);
        });
        state.zoomLabelEl = resetBtn;

        const inBtn = group.createEl("button", {
          cls: "xmr-toolbar-btn xmr-btn-icon-only",
          attr: {
            type: "button",
            title: tb.zoomIn,
            "aria-label": tb.zoomIn
          }
        });
        inBtn.appendChild(createUiIcon("zoom-in"));
        inBtn.addEventListener("click", () => this.zoomAroundCenter(ctx, state, state.zoom * 1.18));

        const fitBtn = group.createEl("button", {
          cls: "xmr-toolbar-btn xmr-btn-icon-only",
          attr: {
            type: "button",
            title: tb.fitDiagram,
            "aria-label": tb.fitDiagram
          }
        });
        fitBtn.appendChild(createUiIcon("fit"));
        fitBtn.addEventListener("click", () => {
          const layout = state.lastLayout ?? this.computeLayout(ctx)?.layout;
          if (!layout) return;
          const paddingPx = ctx.resolvedStyle?.geometry.canvasPadding ?? 20;
          const stageW = ctx.stageEl.clientWidth || layout.shellWidth;
          const stageH = ctx.stageEl.clientHeight || layout.stageHeight;
          const fit = calculateStageFit({
            svgWidth: ctx.metrics.width,
            svgHeight: ctx.metrics.height,
            stageWidth: stageW,
            stageHeight: stageH,
            paddingPx
          });
          state.userAdjusted = true;
          state.hasPanned = false;
          state.zoom = fit.zoom;
          state.panX = fit.panX;
          state.panY = fit.panY;
          this.animateNextTransform(ctx, state);
          this.applyTransform(ctx, state);
          this.persistState(ctx, state);
        });

        const wheelBtn = group.createEl("button", {
          cls: "xmr-toolbar-btn xmr-btn-icon-only",
          attr: { type: "button" }
        });
        wheelBtn.appendChild(createUiIcon("wheel"));
        const syncWheelBtn = (on: boolean): void => {
          const label = on ? tb.wheelZoomOn : tb.wheelZoomOff;
          wheelBtn.classList.toggle("is-active", on);
          wheelBtn.title = label;
          wheelBtn.setAttribute("aria-label", label);
          wheelBtn.setAttribute("aria-pressed", String(on));
        };
        syncWheelBtn(state.wheelZoomActive || ctx.settings.wheelZoomByDefault);
        wheelBtn.addEventListener("click", () => {
          state.wheelZoomActive = !state.wheelZoomActive;
          syncWheelBtn(state.wheelZoomActive || ctx.settings.wheelZoomByDefault);
          syncWheelAttr();
          this.persistState(ctx, state);
        });

        const fsBtn = group.createEl("button", {
          cls: "xmr-toolbar-btn xmr-btn-icon-only",
          attr: {
            type: "button",
            title: tb.fullscreen,
            "aria-label": tb.fullscreen
          }
        });
        fsBtn.appendChild(createUiIcon("fullscreen"));
        fsBtn.addEventListener("click", () => {
          new FullscreenDiagramModal(this.app, ctx).open();
        });
      }
    });
  }
}
