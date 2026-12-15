import { Notice } from "obsidian";
import { getDiagramCapabilities } from "../../core/capabilities.ts";
import type {
  DiagramContext,
  DiagramPlugin,
  DiagramType,
  InlineEditRequest
} from "../../core/types.ts";
import { getMessages } from "../../i18n/index.ts";
import {
  findEdgeLabel,
  findFlowchartNodeByLabelText,
  findSubgraphTitle,
  FlowchartDialect,
  replaceEdgeLabel,
  replaceSubgraphTitle
} from "./dialects/flowchart.ts";
import type { InlineEditDialect, NodeLabelReplaceResult } from "./dialects/types.ts";

function inferDialectTypeFromSource(source: string): DiagramType {
  const lines = source.split(/\r?\n/);
  let i = 0;
  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (!trimmed || trimmed.startsWith("%%")) {
      i++;
      continue;
    }
    if (trimmed === "---") {
      i++;
      while (i < lines.length && lines[i].trim() !== "---") i++;
      if (i < lines.length && lines[i].trim() === "---") i++;
      continue;
    }
    break;
  }
  const rest = lines.slice(i).join("\n").trimStart().toLowerCase();
  if (/^(flowchart|graph)\b/.test(rest)) return "flowchart";
  return "unknown";
}

function isInClusterTitleZone(clusterEl: Element, evt: MouseEvent): boolean {
  if ((evt.target as Element | null)?.closest(".pele-cluster-label, .cluster-label, .xmr-cluster-title")) {
    return true;
  }
  const rect = clusterEl.getBoundingClientRect();
  return evt.clientY - rect.top <= 38;
}

export class InlineEditPlugin implements DiagramPlugin {
  readonly id = "inline-edit";
  readonly name = "Inline text editing";
  readonly description =
    "Double-click flowchart nodes, subgraph titles, or edge labels to edit and write back to Markdown.";

  private readonly dialects = new Map<DiagramType, InlineEditDialect>();
  private readonly outsideCleanups = new WeakMap<DiagramContext, () => void>();

  constructor(dialects?: InlineEditDialect[]) {
    const list = dialects ?? [new FlowchartDialect()];
    for (const d of list) {
      this.dialects.set(d.diagramType, d);
    }
  }

  onInteract(ctx: DiagramContext): void {
    const caps = getDiagramCapabilities(ctx.diagramType);
    const canInferFlowchart =
      ctx.diagramType === "unknown" && inferDialectTypeFromSource(ctx.source) === "flowchart";
    if (caps.supportsInlineEdit || canInferFlowchart) {
      ctx.hostEl.classList.add("xmr-editable");
    }

    const handleEditTarget = async (req: InlineEditRequest): Promise<void> => {
      const ie = getMessages(ctx.settings.uiLanguage).inlineEdit;
      if (!ctx.locator.canWriteBack()) {
        new Notice(ie.cannotWriteBack);
        return;
      }

      const latestSource = (await ctx.locator.readSource()) ?? ctx.source;
      if (latestSource) {
        ctx.source = latestSource;
      }

      let dialect = this.dialects.get(ctx.diagramType);
      if (!dialect && ctx.diagramType === "unknown") {
        const inferred = inferDialectTypeFromSource(ctx.source);
        if (inferred !== "unknown") {
          ctx.diagramType = inferred;
          dialect = this.dialects.get(inferred);
        }
      }

      if (!dialect || ctx.diagramType !== "flowchart") {
        new Notice(ie.unsupportedType(ctx.diagramType));
        return;
      }

      if (req.targetType === "node") {
        let nodeId = req.id ?? dialect.extractNodeId(req.element);
        let lookup = nodeId
          ? dialect.findNodeLabel(ctx.source, nodeId)
          : { status: "not-found" as const, nodeId: "", reason: "Could not resolve node ID." };

        if (lookup.status !== "found") {
          const visibleText = req.visibleText ?? req.element.textContent ?? "";
          const byText = findFlowchartNodeByLabelText(ctx.source, visibleText);
          if (byText.status === "found" && byText.nodeId) {
            nodeId = byText.nodeId;
            lookup = byText;
          }
        }

        if (lookup.status !== "found" || !nodeId) {
          new Notice(lookup.reason ?? ie.cannotLocateNode);
          return;
        }

        const resolvedNodeId = nodeId;
        const activeDialect = dialect;
        this.openInlinePopover(
          ctx,
          req.element,
          ie.pillNode,
          resolvedNodeId,
          lookup.currentText ?? "",
          (source, nextText) => activeDialect.replaceNodeLabel(source, resolvedNodeId, nextText)
        );
        return;
      }

      if (req.targetType === "cluster") {
        const clusterId =
          req.id ??
          req.element.getAttribute("data-id") ??
          req.element.getAttribute("data-cluster-id");
        const visibleTitle =
          req.visibleText ??
          req.element.getAttribute("data-xmr-full-title") ??
          req.element.querySelector(".pele-cluster-label, .cluster-label, .xmr-cluster-title, text")?.textContent ??
          "";
        const lookup = findSubgraphTitle(ctx.source, clusterId, visibleTitle);
        if (lookup.status !== "found") {
          new Notice(lookup.reason ?? ie.cannotEditCluster);
          return;
        }

        this.openInlinePopover(
          ctx,
          req.element,
          ie.pillCluster,
          lookup.clusterId,
          lookup.currentText ?? "",
          (source, nextText) =>
            replaceSubgraphTitle(source, lookup.clusterId, visibleTitle, nextText)
        );
        return;
      }

      if (req.targetType === "edge-label") {
        const visibleText = req.visibleText ?? req.element.textContent ?? "";
        const lookup = findEdgeLabel(ctx.source, visibleText);
        if (lookup.status !== "found") {
          new Notice(lookup.reason ?? ie.cannotEditEdgeLabel);
          return;
        }

        this.openInlinePopover(
          ctx,
          req.element,
          ie.pillEdge,
          ie.edgeLabelTitle,
          lookup.currentText ?? "",
          (source, nextText) => replaceEdgeLabel(source, visibleText, nextText)
        );
      }
    };

    const onDblClick = (evt: MouseEvent): void => {
      if (ctx.getInteractionMode() === "fullscreen") return;
      const capsNow = getDiagramCapabilities(ctx.diagramType);
      if (
        !capsNow.supportsInlineEdit &&
        !(ctx.diagramType === "unknown" && inferDialectTypeFromSource(ctx.source) === "flowchart")
      ) {
        return;
      }
      const target = evt.target as Element | null;
      if (!target || target.closest(".xmr-toolbar, .xmr-inline-editor, .xmr-selection-bar")) return;

      const nodeEl = target.closest(".pele-node, .node");
      if (nodeEl && ctx.svgEl.contains(nodeEl)) {
        evt.preventDefault();
        evt.stopImmediatePropagation();
        evt.stopPropagation();
        ctx.hostEl.dispatchEvent(new CustomEvent("xmr:dblclick-edit"));
        void handleEditTarget({ targetType: "node", element: nodeEl });
        return;
      }

      const edgeLabelEl = target.closest(".pele-edge-label, .edgeLabel");
      if (edgeLabelEl && ctx.svgEl.contains(edgeLabelEl)) {
        evt.preventDefault();
        evt.stopImmediatePropagation();
        evt.stopPropagation();
        ctx.hostEl.dispatchEvent(new CustomEvent("xmr:dblclick-edit"));
        void handleEditTarget({
          targetType: "edge-label",
          element: edgeLabelEl,
          visibleText: edgeLabelEl.textContent ?? ""
        });
        return;
      }

      const clusterLabelEl = target.closest(".pele-cluster-label, .cluster-label, .xmr-cluster-title");
      const clusterEl = target.closest(".pele-cluster, .cluster");
      if (
        clusterEl &&
        ctx.svgEl.contains(clusterEl) &&
        (clusterLabelEl || isInClusterTitleZone(clusterEl, evt))
      ) {
        evt.preventDefault();
        evt.stopImmediatePropagation();
        evt.stopPropagation();
        ctx.hostEl.dispatchEvent(new CustomEvent("xmr:dblclick-edit"));
        void handleEditTarget({
          targetType: "cluster",
          element: clusterEl,
          visibleText:
            clusterEl.getAttribute("data-xmr-full-title") ??
            clusterLabelEl?.textContent ??
            clusterEl.querySelector(".pele-cluster-label, .cluster-label, .xmr-cluster-title, text")?.textContent ??
            ""
        });
      }
    };

    const onEditRequest = (evt: Event): void => {
      const custom = evt as CustomEvent<InlineEditRequest>;
      if (!custom.detail) return;
      void handleEditTarget(custom.detail);
    };

    // Capture on stageEl so inline editing intercepts BEFORE Pele's native .mermaid dblclick zoom
    ctx.stageEl.addEventListener("dblclick", onDblClick, { capture: true });
    ctx.hostEl.addEventListener("xmr:edit-request", onEditRequest);
    ctx.addCleanup(() => {
      ctx.stageEl.removeEventListener("dblclick", onDblClick, { capture: true });
      ctx.hostEl.removeEventListener("xmr:edit-request", onEditRequest);
      this.closePopover(ctx);
      ctx.hostEl.classList.remove("xmr-editable");
    });
  }

  onDestroy(ctx: DiagramContext): void {
    this.closePopover(ctx);
    ctx.hostEl.classList.remove("xmr-editable");
  }

  private closePopover(ctx: DiagramContext): void {
    const cleanupOutside = this.outsideCleanups.get(ctx);
    if (cleanupOutside) {
      cleanupOutside();
      this.outsideCleanups.delete(ctx);
    }

    const existing = ctx.hostEl.querySelector(".xmr-inline-editor");
    if (existing) {
      existing.remove();
    }
    if (ctx.getInteractionMode() === "editing") {
      ctx.setInteractionMode("idle");
    }
  }

  private repositionPopover(
    ctx: DiagramContext,
    popover: HTMLElement,
    anchorEl: Element
  ): void {
    const hostRect = ctx.hostEl.getBoundingClientRect();
    const anchorRect = anchorEl.getBoundingClientRect();
    const popWidth = 280;
    const rawLeft = anchorRect.left - hostRect.left + anchorRect.width / 2 - popWidth / 2;
    const clampedLeft = Math.max(8, Math.min(rawLeft, Math.max(8, hostRect.width - popWidth - 8)));
    const rawTop = anchorRect.bottom - hostRect.top + 8;
    const clampedTop = Math.max(8, Math.min(rawTop, Math.max(8, hostRect.height - 140)));

    popover.setCssProps({
      left: `${Math.round(clampedLeft)}px`,
      top: `${Math.round(clampedTop)}px`
    });
  }

  private openInlinePopover(
    ctx: DiagramContext,
    anchorEl: Element,
    targetTypeLabel: string,
    headerTitle: string,
    initialText: string,
    applyReplace: (source: string, nextText: string) => NodeLabelReplaceResult
  ): void {
    this.closePopover(ctx);
    ctx.setInteractionMode("editing");
    ctx.hostEl.dispatchEvent(new CustomEvent("xmr:editing-start"));

    const popover = ctx.hostEl.createDiv({ cls: "xmr-inline-editor" });

    const stopBubble = (evt: Event): void => {
      evt.stopPropagation();
    };
    popover.addEventListener("mousedown", stopBubble);
    popover.addEventListener("click", stopBubble);
    popover.addEventListener("dblclick", stopBubble);
    popover.addEventListener("keydown", stopBubble);

    this.repositionPopover(ctx, popover, anchorEl);

    const header = popover.createDiv({ cls: "xmr-inline-editor-header" });
    header.createSpan({ cls: "xmr-inline-editor-pill", text: targetTypeLabel });
    header.createSpan({ cls: "xmr-inline-editor-title", text: headerTitle });

    const textarea = popover.createEl("textarea", {
      cls: "xmr-inline-editor-input",
      attr: {
        rows: String(Math.min(5, Math.max(2, initialText.split("\n").length)))
      }
    });
    textarea.value = initialText;

    const autoResize = (): void => {
      textarea.setCssStyles({ height: "auto" });
      textarea.setCssStyles({ height: `${Math.min(180, Math.max(52, textarea.scrollHeight))}px` });
    };

    const ie = getMessages(ctx.settings.uiLanguage).inlineEdit;
    const actions = popover.createDiv({ cls: "xmr-inline-editor-actions" });
    actions.createSpan({ cls: "xmr-inline-editor-hint", text: ie.hint });

    const cancelBtn = actions.createEl("button", {
      cls: "xmr-toolbar-btn",
      text: ie.cancel,
      attr: { type: "button" }
    });

    const saveBtn = actions.createEl("button", {
      cls: "xmr-toolbar-btn xmr-btn-primary",
      text: ie.save,
      attr: { type: "button" }
    });
    saveBtn.disabled = true;

    const syncSaveState = (): void => {
      saveBtn.disabled = textarea.value === initialText;
    };

    textarea.addEventListener("input", () => {
      autoResize();
      syncSaveState();
    });

    const commit = async (): Promise<void> => {
      const nextText = textarea.value;
      if (nextText === initialText) {
        this.closePopover(ctx);
        return;
      }

      const latestSource = (await ctx.locator.readSource()) ?? ctx.source;
      const result = applyReplace(latestSource, nextText);
      if (!result.ok) {
        new Notice(result.reason);
        this.closePopover(ctx);
        return;
      }

      // Migrate persisted viewport & style overrides to the new source hash BEFORE Obsidian re-renders
      ctx.migratePersistedState(result.nextSource);

      const ok = await ctx.locator.writeBack(result.nextSource);
      if (!ok) {
        new Notice(ie.writeBackFailed);
        this.closePopover(ctx);
        return;
      }

      ctx.source = result.nextSource;
      this.closePopover(ctx);
    };

    cancelBtn.addEventListener("click", () => this.closePopover(ctx));
    saveBtn.addEventListener("click", () => {
      void commit();
    });

    textarea.addEventListener("keydown", (evt) => {
      if (evt.key === "Escape") {
        evt.preventDefault();
        this.closePopover(ctx);
      } else if (evt.key === "Enter" && !evt.shiftKey) {
        evt.preventDefault();
        void commit();
      }
    });

    let trackRaf: number | null = null;
    const onViewportTransform = (): void => {
      if (trackRaf !== null) return;
      trackRaf = window.requestAnimationFrame(() => {
        trackRaf = null;
        if (popover.isConnected && anchorEl.isConnected) {
          this.repositionPopover(ctx, popover, anchorEl);
        }
      });
    };
    ctx.hostEl.addEventListener("xmr:viewport-transform", onViewportTransform);

    const onOutsidePointerDown = (evt: PointerEvent): void => {
      const target = evt.target as Node | null;
      if (target && !popover.contains(target)) {
        this.closePopover(ctx);
      }
    };
    window.addEventListener("pointerdown", onOutsidePointerDown, true);
    this.outsideCleanups.set(ctx, () => {
      if (trackRaf !== null) window.cancelAnimationFrame(trackRaf);
      ctx.hostEl.removeEventListener("xmr:viewport-transform", onViewportTransform);
      window.removeEventListener("pointerdown", onOutsidePointerDown, true);
    });

    window.requestAnimationFrame(() => {
      autoResize();
      textarea.focus();
      textarea.select();
    });
  }
}
