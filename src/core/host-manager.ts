import { ViewPlugin, type EditorView, type ViewUpdate } from "@codemirror/view";
import type { Extension } from "@codemirror/state";
import type { MarkdownPostProcessorContext, Plugin } from "obsidian";
import type { ColorMode, ResolvedStyle } from "../styles/types.ts";
import { stripLayoutStyleProperties } from "../plugins/theme/sequence-layout.ts";
import { DiagramPipeline, type ManagedDiagramContext } from "./pipeline.ts";
import { createLivePreviewLocator, createReadingViewLocator } from "./source-locator.ts";
import {
  buildDiagramPersistenceKey,
  DiagramStateStore,
  type PersistedDiagramState
} from "./state-store.ts";
import type {
  DiagramType,
  InlineEditRequest,
  InteractionMode,
  MotionMode,
  RendererAdapter,
  SourceLocator,
  SvgMetrics,
  ToolbarSlotItem,
  XMermaidSettings
} from "./types.ts";

function getActiveColorMode(): ColorMode {
  return document.body.classList.contains("theme-dark") ? "dark" : "light";
}

interface MountedRecord {
  ctx: ManagedDiagramContext;
  originalParent: HTMLElement;
  originalNextSibling: ChildNode | null;
  cleanups: Array<() => void>;
}

export type GlobalSettingChangeHandler = <K extends keyof XMermaidSettings>(
  key: K,
  value: XMermaidSettings[K],
  options?: { refresh?: boolean }
) => void;

export class HostManager {
  private readonly plugin: Plugin;
  private readonly adapter: RendererAdapter;
  private readonly pipeline: DiagramPipeline;
  private readonly getSettings: () => XMermaidSettings;
  private readonly onGlobalSettingChange?: GlobalSettingChangeHandler;

  private readonly mounted = new Map<HTMLElement, MountedRecord>();
  private readonly ancestorRefCounts = new WeakMap<Element, number>();
  private readonly mounting = new Set<HTMLElement>();
  private readonly pendingObservers = new Map<HTMLElement, MutationObserver>();
  private readonly stateStore = new DiagramStateStore(300);
  private themeObserver: MutationObserver | null = null;
  private lastColorMode: ColorMode = getActiveColorMode();
  private nextId = 1;

  constructor(
    plugin: Plugin,
    adapter: RendererAdapter,
    pipeline: DiagramPipeline,
    getSettings: () => XMermaidSettings,
    onGlobalSettingChange?: GlobalSettingChangeHandler
  ) {
    this.plugin = plugin;
    this.adapter = adapter;
    this.pipeline = pipeline;
    this.getSettings = getSettings;
    this.onGlobalSettingChange = onGlobalSettingChange;
  }

  register(): void {
    this.plugin.registerMarkdownPostProcessor((el, postCtx) => {
      this.processReadingViewElement(el, postCtx);
    });

    this.plugin.registerEditorExtension(this.createLivePreviewExtension());

    this.lastColorMode = getActiveColorMode();
    this.themeObserver = new MutationObserver(() => {
      const nextMode = getActiveColorMode();
      if (nextMode === this.lastColorMode) return;
      this.lastColorMode = nextMode;
      this.refreshAll();
    });
    this.themeObserver.observe(document.body, {
      attributes: true,
      attributeFilter: ["class"]
    });
  }

  refreshAll(): void {
    this.pruneDetached();
    const colorMode = getActiveColorMode();
    for (const record of this.mounted.values()) {
      record.ctx.colorMode = colorMode;
      const svg = record.ctx.mermaidEl.querySelector("svg");
      if (svg instanceof SVGSVGElement && svg !== record.ctx.svgEl) {
        record.ctx.svgEl = svg;
        record.ctx.metrics = this.adapter.extractSvgMetrics(svg);
      }
      this.pipeline.refresh(record.ctx);
    }
  }

  broadcastSettingsChange(): void {
    this.pruneDetached();
    for (const record of this.mounted.values()) {
      record.ctx.hostEl.dispatchEvent(new CustomEvent("xmr:settings-changed"));
    }
  }

  destroyAll(): void {
    for (const observer of this.pendingObservers.values()) {
      observer.disconnect();
    }
    this.pendingObservers.clear();

    if (this.themeObserver) {
      this.themeObserver.disconnect();
      this.themeObserver = null;
    }

    for (const mermaidEl of Array.from(this.mounted.keys())) {
      this.unmount(mermaidEl);
    }

    this.stateStore.clear();
  }

  private processReadingViewElement(el: HTMLElement, postCtx: MarkdownPostProcessorContext): void {
    const mermaidEls = this.findMermaidElements(el);
    if (mermaidEls.length === 0) return;

    for (const mermaidEl of mermaidEls) {
      this.waitUntilConnected(mermaidEl, 10, () => {
        // Obsidian also runs MarkdownPostProcessor for Live Preview blocks;
        // defer Live Preview widgets to the CM6 ViewPlugin so EditorView & write-back work cleanly.
        if (mermaidEl.closest(".cm-editor, .markdown-source-view")) {
          return;
        }
        const locator = createReadingViewLocator(
          this.plugin.app,
          postCtx.sourcePath,
          el,
          mermaidEl,
          postCtx
        );
        this.attachWhenReady(mermaidEl, "reading", locator);
      });
    }
  }

  private waitUntilConnected(
    el: HTMLElement,
    remainingFrames: number,
    onReady: () => void
  ): void {
    if (el.isConnected) {
      onReady();
      return;
    }
    if (remainingFrames <= 0) return;
    window.requestAnimationFrame(() => {
      this.waitUntilConnected(el, remainingFrames - 1, onReady);
    });
  }

  private createLivePreviewExtension(): Extension {
    const scanLivePreview = (view: EditorView): void => {
      this.scanLivePreviewDom(view);
    };
    return ViewPlugin.fromClass(
      class {
        private rafId: number | null = null;

        constructor(view: EditorView) {
          this.scheduleScan(view);
        }

        update(update: ViewUpdate): void {
          if (update.docChanged || update.viewportChanged || update.geometryChanged) {
            this.scheduleScan(update.view);
          }
        }

        destroy(): void {
          if (this.rafId !== null) {
            window.cancelAnimationFrame(this.rafId);
            this.rafId = null;
          }
        }

        private scheduleScan(view: EditorView): void {
          if (this.rafId !== null) return;
          this.rafId = window.requestAnimationFrame(() => {
            this.rafId = null;
            scanLivePreview(view);
          });
        }
      }
    );
  }

  private resolveLivePreviewScopeKey(view: EditorView): string {
    const leafPath = view.dom
      .closest(".workspace-leaf-content")
      ?.getAttribute("data-path");
    if (leafPath) return leafPath;
    return this.plugin.app.workspace.getActiveFile()?.path ?? "live-preview";
  }

  private scanLivePreviewDom(view: EditorView): void {
    this.pruneDetached();
    const scopeKey = this.resolveLivePreviewScopeKey(view);
    const candidates = view.dom.querySelectorAll<HTMLElement>(
      ".cm-preview-code-block .mermaid, .cm-embed-block .mermaid"
    );

    candidates.forEach((mermaidEl) => {
      if (this.mounted.has(mermaidEl) || mermaidEl.closest(".xmr-shell")) {
        return;
      }
      const blockEl =
        mermaidEl.closest<HTMLElement>(".cm-embed-block, .cm-preview-code-block") ?? mermaidEl;
      const locator = createLivePreviewLocator(view, blockEl, scopeKey);
      this.attachWhenReady(mermaidEl, "live-preview", locator);
    });
  }

  private findMermaidElements(root: HTMLElement): HTMLElement[] {
    const results: HTMLElement[] = [];
    if (root.classList.contains("mermaid")) {
      results.push(root);
    }
    root.querySelectorAll<HTMLElement>(".mermaid").forEach((el) => {
      if (!results.includes(el)) {
        results.push(el);
      }
    });
    return results;
  }

  private attachWhenReady(
    mermaidEl: HTMLElement,
    viewMode: "reading" | "live-preview",
    locator: SourceLocator
  ): void {
    if (this.mounted.has(mermaidEl) || mermaidEl.closest(".xmr-shell")) {
      return;
    }

    const existingSvg = mermaidEl.querySelector("svg");
    if (existingSvg instanceof SVGSVGElement) {
      void this.mountDiagram(mermaidEl, existingSvg, viewMode, locator);
      return;
    }

    if (this.pendingObservers.has(mermaidEl)) {
      return;
    }

    const observer = new MutationObserver(() => {
      if (!mermaidEl.isConnected) {
        observer.disconnect();
        this.pendingObservers.delete(mermaidEl);
        return;
      }
      const svg = mermaidEl.querySelector("svg");
      if (svg instanceof SVGSVGElement) {
        observer.disconnect();
        this.pendingObservers.delete(mermaidEl);
        void this.mountDiagram(mermaidEl, svg, viewMode, locator);
      }
    });

    observer.observe(mermaidEl, { childList: true, subtree: true });
    this.pendingObservers.set(mermaidEl, observer);

    window.setTimeout(() => {
      const pending = this.pendingObservers.get(mermaidEl);
      if (pending === observer) {
        pending.disconnect();
        this.pendingObservers.delete(mermaidEl);
      }
    }, 5000);
  }

  private async mountDiagram(
    mermaidEl: HTMLElement,
    svgEl: SVGSVGElement,
    viewMode: "reading" | "live-preview",
    locator: SourceLocator
  ): Promise<void> {
    if (
      !mermaidEl.isConnected ||
      this.mounted.has(mermaidEl) ||
      this.mounting.has(mermaidEl) ||
      mermaidEl.closest(".xmr-shell")
    ) {
      return;
    }

    const parent = mermaidEl.parentElement;
    if (!parent) return;

    this.mounting.add(mermaidEl);
    let source = "";
    try {
      source = (await locator.readSource()) ?? "";
    } finally {
      this.mounting.delete(mermaidEl);
    }

    if (!mermaidEl.isConnected || this.mounted.has(mermaidEl) || mermaidEl.closest(".xmr-shell")) {
      return;
    }

    const nextSibling = mermaidEl.nextSibling;

    const hostEl = createDiv({ cls: "xmr-shell" });
    hostEl.dataset.xmrView = viewMode;

    const toolbarEl = hostEl.createDiv({ cls: "xmr-toolbar" });
    const stageEl = hostEl.createDiv({ cls: "xmr-stage" });
    const canvasEl = stageEl.createDiv({ cls: "xmr-canvas" });

    parent.insertBefore(hostEl, mermaidEl);
    canvasEl.appendChild(mermaidEl);

    const markedAncestors = this.markDiagramAncestors(hostEl);

    const breakoutEl =
      viewMode === "live-preview"
        ? (hostEl.closest<HTMLElement>(".cm-preview-code-block, .cm-embed-block") ?? hostEl)
        : hostEl;
    if (breakoutEl !== hostEl) {
      breakoutEl.classList.add("xmr-breakout-host");
    }

    let interactionMode: InteractionMode = "idle";
    let currentSvgEl: SVGSVGElement = svgEl;
    let mountedCtx: ManagedDiagramContext | null = null;
    const cleanups: Array<() => void> = [];
    const pluginState = new Map<string, unknown>();
    const toolbarItems = new Map<string, ToolbarSlotItem>();
    const diagramType: DiagramType = this.adapter.detectDiagramType(source, svgEl);
    const metrics: SvgMetrics = this.adapter.extractSvgMetrics(svgEl);

    // Detach Obsidian 1.15+ native inner zoom controls & strip intermediate wrapper inline styles
    const resetWrapperEls: Element[] = [];
    const detachedNativeEls: Array<{ el: Element; parent: Node; nextSibling: Node | null }> = [];
    const savedStyles: Array<{ el: Element; origStyle: string | null }> = [];
    const recordedStyleEls = new WeakSet<Element>();
    const wrapperSet = new WeakSet<Element>();
    wrapperSet.add(mermaidEl);

    const recordAndStripStyle = (el: Element): void => {
      if (!recordedStyleEls.has(el)) {
        recordedStyleEls.add(el);
        savedStyles.push({
          el,
          origStyle: el.getAttribute("style")
        });
      }
      const rawStyle = el.getAttribute("style");
      if (rawStyle !== null) {
        const cleaned = stripLayoutStyleProperties(rawStyle);
        if (cleaned !== rawStyle) {
          if (cleaned) {
            el.setAttribute("style", cleaned);
          } else {
            el.removeAttribute("style");
          }
        }
      }
    };

    // Strip any pre-existing Pele inline styles (max-width / transform / width) on svgEl once on mount
    recordAndStripStyle(currentSvgEl);

    const sanitizeNativeMermaidTree = (): void => {
      const latest = mermaidEl.querySelector("svg");
      if (latest instanceof SVGSVGElement) {
        currentSvgEl = latest;
      }
      const containers: HTMLElement[] = [mermaidEl];
      let walker: HTMLElement | null = currentSvgEl.parentElement;
      while (walker && walker !== mermaidEl) {
        wrapperSet.add(walker);
        walker.classList.add("xmr-native-wrapper-reset");
        if (!resetWrapperEls.includes(walker)) {
          resetWrapperEls.push(walker);
        }
        containers.push(walker);
        walker = walker.parentElement;
      }

      recordAndStripStyle(mermaidEl);
      for (let i = 1; i < containers.length; i++) {
        recordAndStripStyle(containers[i]);
      }

      for (const container of containers) {
        for (const child of Array.from(container.children)) {
          if (child === currentSvgEl || child.contains(currentSvgEl)) continue;
          const tag = child.tagName.toLowerCase();
          if (tag === "style" || tag === "link" || tag === "svg") continue;
          child.classList.add("xmr-hidden-native-ui");
          detachedNativeEls.push({
            el: child,
            parent: container,
            nextSibling: child.nextSibling
          });
          container.removeChild(child);
        }
      }
    };

    sanitizeNativeMermaidTree();

    let resyncRaf: number | null = null;
    const nativeGuardObserver = new MutationObserver((mutations) => {
      let needsSweep = false;
      let viewBoxChanged = false;
      for (const mutation of mutations) {
        if (mutation.type === "childList" && mutation.addedNodes.length > 0) {
          needsSweep = true;
        } else if (
          mutation.type === "attributes" &&
          mutation.attributeName === "style" &&
          mutation.target.instanceOf(Element) &&
          wrapperSet.has(mutation.target) &&
          mutation.target.hasAttribute("style")
        ) {
          recordAndStripStyle(mutation.target);
        } else if (
          mutation.type === "attributes" &&
          mutation.attributeName === "viewBox" &&
          mutation.target === currentSvgEl
        ) {
          viewBoxChanged = true;
        }
      }
      if (needsSweep) {
        sanitizeNativeMermaidTree();
      }
      if (needsSweep || viewBoxChanged) {
        const latestSvg = mermaidEl.querySelector("svg");
        if (latestSvg instanceof SVGSVGElement) {
          const latestMetrics = this.adapter.extractSvgMetrics(latestSvg);
          const metricsChanged =
            mountedCtx !== null &&
            (Math.abs(latestMetrics.width - mountedCtx.metrics.width) > 2 ||
              Math.abs(latestMetrics.height - mountedCtx.metrics.height) > 2);
          if (latestSvg !== currentSvgEl || metricsChanged) {
            currentSvgEl = latestSvg;
            recordAndStripStyle(latestSvg);
            if (resyncRaf === null) {
              resyncRaf = window.requestAnimationFrame(() => {
                resyncRaf = null;
                if (mountedCtx && mountedCtx.hostEl.isConnected) {
                  mountedCtx.requestRefresh();
                }
              });
            }
          }
        }
      }
    });
    nativeGuardObserver.observe(mermaidEl, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["style", "viewBox"]
    });

    cleanups.push(() => {
      nativeGuardObserver.disconnect();
      if (resyncRaf !== null) {
        window.cancelAnimationFrame(resyncRaf);
        resyncRaf = null;
      }
      for (const el of resetWrapperEls) el.classList.remove("xmr-native-wrapper-reset");
      for (const item of savedStyles) {
        if (item.origStyle === null) {
          item.el.removeAttribute("style");
        } else {
          item.el.setAttribute("style", item.origStyle);
        }
      }
      for (let i = detachedNativeEls.length - 1; i >= 0; i--) {
        const item = detachedNativeEls[i];
        item.el.classList.remove("xmr-hidden-native-ui");
        if (item.parent.isConnected) {
          const ref =
            item.nextSibling && item.nextSibling.parentNode === item.parent
              ? item.nextSibling
              : null;
          item.parent.insertBefore(item.el, ref);
        }
      }
      this.unmarkDiagramAncestors(markedAncestors);
      if (breakoutEl !== hostEl) {
        breakoutEl.classList.remove("xmr-breakout-host", "xmr-breakout-active");
        breakoutEl.setCssProps({
          "--xmr-breakout-width": "",
          "--xmr-breakout-offset": ""
        });
      }
    });

    const deterministicContent =
      source.trim() ||
      (svgEl.textContent?.replace(/\s+/g, " ").trim() ?? "") ||
      `dims:${Math.round(metrics.width)}x${Math.round(metrics.height)}`;
    let activePersistenceKey = buildDiagramPersistenceKey(
      locator.getScopeKey(),
      deterministicContent
    );
    const persisted = this.stateStore.get(activePersistenceKey);
    const restoredMotionMode: MotionMode | null =
      persisted?.motionModeOverride ??
      (persisted?.motionOverride !== undefined && persisted.motionOverride !== null
        ? persisted.motionOverride
          ? "all"
          : "off"
        : null);

    // Prevent Live Preview CodeMirror from collapsing the rendered block when clicking/dblclicking inside
    if (viewMode === "live-preview") {
      const stopCmCollapse = (evt: Event): void => {
        const path = typeof evt.composedPath === "function" ? evt.composedPath() : [];
        const target = evt.target as HTMLElement | null;
        if (
          path.includes(stageEl) ||
          path.includes(toolbarEl) ||
          Boolean(target?.closest(".xmr-stage, .xmr-toolbar, .xmr-inline-editor, .xmr-selection-bar"))
        ) {
          evt.stopPropagation();
        }
      };
      hostEl.addEventListener("mousedown", stopCmCollapse);
      hostEl.addEventListener("click", stopCmCollapse);
      hostEl.addEventListener("dblclick", stopCmCollapse);
      cleanups.push(() => {
        hostEl.removeEventListener("mousedown", stopCmCollapse);
        hostEl.removeEventListener("click", stopCmCollapse);
        hostEl.removeEventListener("dblclick", stopCmCollapse);
      });
    }

    const getSettings = this.getSettings;
    const pipeline = this.pipeline;
    const adapter = this.adapter;
    const stateStore = this.stateStore;
    const onGlobalSettingChange = this.onGlobalSettingChange;

    const ctx: ManagedDiagramContext = {
      id: `xmr-${this.nextId++}`,
      get persistenceKey() {
        return activePersistenceKey;
      },
      viewMode,
      breakoutEl,
      hostEl,
      toolbarEl,
      stageEl,
      canvasEl,
      mermaidEl,
      svgEl,
      source,
      diagramType,
      metrics,
      colorMode: getActiveColorMode(),
      presetOverrideId: persisted?.presetOverrideId ?? null,
      motionOverride: restoredMotionMode,
      resolvedStyle: null as ResolvedStyle | null,
      get settings() {
        return getSettings();
      },
      locator,
      getInteractionMode() {
        return interactionMode;
      },
      setInteractionMode(mode: InteractionMode) {
        interactionMode = mode;
        hostEl.dataset.xmrMode = mode;
      },
      registerToolbarItem(item: ToolbarSlotItem) {
        toolbarItems.set(item.id, item);
      },
      clearToolbarItems() {
        toolbarItems.clear();
        toolbarEl.replaceChildren();
      },
      flushToolbar() {
        toolbarEl.replaceChildren();
        const sorted = Array.from(toolbarItems.values()).sort((a, b) => a.order - b.order);
        for (const item of sorted) {
          const slot = toolbarEl.createDiv({ cls: "xmr-toolbar-slot" });
          slot.dataset.xmrSlot = item.id;
          item.render(slot);
        }
      },
      addCleanup(cleanup: () => void) {
        cleanups.push(cleanup);
      },
      requestRefresh() {
        const latestSvg = mermaidEl.querySelector("svg");
        if (latestSvg instanceof SVGSVGElement) {
          const latestMetrics = adapter.extractSvgMetrics(latestSvg);
          if (
            latestSvg !== ctx.svgEl ||
            Math.abs(latestMetrics.width - ctx.metrics.width) > 1 ||
            Math.abs(latestMetrics.height - ctx.metrics.height) > 1
          ) {
            ctx.svgEl = latestSvg;
            ctx.metrics = latestMetrics;
          }
        }
        ctx.colorMode = getActiveColorMode();
        pipeline.refresh(ctx);
      },
      getPluginState<T>(key: string): T | undefined {
        return pluginState.get(key) as T | undefined;
      },
      setPluginState<T>(key: string, value: T): void {
        pluginState.set(key, value);
      },
      getPersistedState(): PersistedDiagramState | undefined {
        return stateStore.get(activePersistenceKey);
      },
      savePersistedState(patch: Partial<PersistedDiagramState>): void {
        stateStore.patch(activePersistenceKey, patch);
      },
      migratePersistedState(nextSource: string): void {
        const nextContent = nextSource.trim();
        if (!nextContent) return;
        const nextKey = buildDiagramPersistenceKey(locator.getScopeKey(), nextContent);
        stateStore.migrate(activePersistenceKey, nextKey);
        activePersistenceKey = nextKey;
      },
      requestInlineEdit(request: InlineEditRequest): void {
        hostEl.dispatchEvent(new CustomEvent("xmr:edit-request", { detail: request }));
      },
      setGlobalSetting<K extends keyof XMermaidSettings>(
        key: K,
        value: XMermaidSettings[K],
        options?: { refresh?: boolean }
      ): void {
        onGlobalSettingChange?.(key, value, options);
      }
    };

    mountedCtx = ctx;
    hostEl.dataset.xmrMode = "idle";
    this.mounted.set(mermaidEl, {
      ctx,
      originalParent: parent,
      originalNextSibling: nextSibling,
      cleanups
    });

    this.pipeline.mount(ctx);
  }

  private pruneDetached(): void {
    for (const [mermaidEl] of this.mounted) {
      if (!mermaidEl.isConnected) {
        this.unmount(mermaidEl);
      }
    }
  }

  private unmount(mermaidEl: HTMLElement): void {
    const record = this.mounted.get(mermaidEl);
    if (!record) return;

    this.mounted.delete(mermaidEl);
    this.pipeline.destroy(record.ctx);

    for (let i = record.cleanups.length - 1; i >= 0; i--) {
      try {
        record.cleanups[i]();
      } catch {
        // ignore cleanup errors during teardown
      }
    }

    const { hostEl } = record.ctx;
    if (hostEl.parentElement) {
      if (mermaidEl.parentElement === record.ctx.canvasEl) {
        if (
          record.originalNextSibling &&
          record.originalNextSibling.parentElement === hostEl.parentElement
        ) {
          hostEl.parentElement.insertBefore(mermaidEl, record.originalNextSibling);
        } else {
          hostEl.parentElement.insertBefore(mermaidEl, hostEl);
        }
      }
      hostEl.remove();
    }
  }

  private markDiagramAncestors(hostEl: HTMLElement): Element[] {
    const matched: Element[] = [];
    const selectors = [
      ".cm-sizer",
      ".cm-contentContainer",
      ".cm-content",
      ".cm-embed-block",
      ".cm-preview-code-block",
      ".markdown-preview-sizer",
      ".block-language-mermaid"
    ];
    for (const selector of selectors) {
      let cur: Element | null = hostEl.parentElement;
      while (cur) {
        if (cur.matches(selector)) {
          matched.push(cur);
        }
        cur = cur.parentElement;
      }
    }
    const previewSizer = hostEl.closest(".markdown-preview-sizer");
    if (previewSizer) {
      let cur: Element | null = hostEl.parentElement;
      while (cur && cur !== previewSizer) {
        if (cur.parentElement === previewSizer && cur.tagName.toLowerCase() === "div") {
          matched.push(cur);
          break;
        }
        cur = cur.parentElement;
      }
    }
    const unique = Array.from(new Set(matched));
    for (const el of unique) {
      const next = (this.ancestorRefCounts.get(el) ?? 0) + 1;
      this.ancestorRefCounts.set(el, next);
      el.classList.add("xmr-has-diagram");
    }
    return unique;
  }

  private unmarkDiagramAncestors(ancestors: Element[]): void {
    for (const el of ancestors) {
      const next = (this.ancestorRefCounts.get(el) ?? 1) - 1;
      if (next <= 0) {
        this.ancestorRefCounts.delete(el);
        el.classList.remove("xmr-has-diagram");
      } else {
        this.ancestorRefCounts.set(el, next);
      }
    }
  }
}
