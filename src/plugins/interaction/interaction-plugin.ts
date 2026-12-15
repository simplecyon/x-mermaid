import {
  distancePointToBox,
  findNearestBox,
  getClusterNeighborhood,
  getNodeNeighborhood,
  parseFlowchartGraph,
  type Box2D,
  type FlowchartGraph
} from "../../core/graph-topology.ts";
import { getDiagramCapabilities } from "../../core/capabilities.ts";
import type { DiagramContext, DiagramPlugin } from "../../core/types.ts";
import { getMessages } from "../../i18n/index.ts";
import {
  extractFlowchartNodeId,
  findFlowchartNodeByLabelText
} from "../inline-edit/dialects/flowchart.ts";
import { createUiIcon } from "../../ui/icons.ts";
import { SelectionBarController } from "./selection-bar.ts";
import { ClickDisambiguator } from "./click-disambiguator.ts";

interface EdgeDomBinding {
  groupEl: Element;
  pathEls: Element[];
  fromId?: string;
  toId?: string;
  edgeIndex?: number;
}

interface GraphDomBinding {
  svgEl: SVGSVGElement;
  source: string;
  graph: FlowchartGraph;
  nodeElsById: Map<string, Element[]>;
  elToNodeId: WeakMap<Element, string>;
  clusterElById: Map<string, Element>;
  elToCluster: WeakMap<Element, { id: string; title: string }>;
  edgeBindings: EdgeDomBinding[];
}

interface FocusLockState {
  kind: "node" | "cluster";
  id: string;
  targetEl: Element;
}

interface InteractionState {
  binding: GraphDomBinding | null;
  focusLock: FocusLockState | null;
  hoveredNodeEl: Element | null;
  hoveredEdge: EdgeDomBinding | null;
  pressedNodeEl: Element | null;
  pendingNodeEl: Element | null;
  focusModeBtnEl: HTMLButtonElement | null;
  disambiguator: ClickDisambiguator;
  barController: SelectionBarController;
}

const STATE_KEY = "interaction:state";
const FOCUS_CLASSES = [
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
];
const HOVER_CLASSES = [
  "xmr-node-hover",
  "xmr-node-pressed",
  "xmr-node-pending",
  "xmr-edge-hover",
  "xmr-endpoint-hover",
  "xmr-hover-upstream",
  "xmr-hover-downstream",
  "xmr-hover-both",
  "xmr-edge-flowing"
];

function isMarkerPath(el: Element): boolean {
  return (
    Boolean(el.closest("marker, defs")) ||
    el.classList.contains("arrowMarkerPath") ||
    el.classList.contains("pele-marker") ||
    el.classList.contains("xmr-edge-hit-target")
  );
}

const SVG_NS = "http://www.w3.org/2000/svg";

function injectEdgeHitTarget(groupEl: Element, primaryPath: Element): void {
  const d = primaryPath.getAttribute("d");
  if (!d) return;
  const host = primaryPath.parentElement ?? groupEl;
  if (host.querySelector(".xmr-edge-hit-target")) return;

  const hit = document.createElementNS(SVG_NS, "path");
  hit.setAttribute("d", d);
  hit.setAttribute("fill", "none");
  hit.setAttribute("stroke", "transparent");
  hit.setAttribute("stroke-width", "14");
  hit.setAttribute("pointer-events", "stroke");
  hit.classList.add("xmr-edge-hit-target");
  host.appendChild(hit);
}

function normalizeText(raw: string | null | undefined): string {
  return (raw ?? "").replace(/\s+/g, " ").trim();
}

function getClusterLabelText(clusterEl: Element): string {
  const full = clusterEl.getAttribute("data-xmr-full-title");
  if (full) return normalizeText(full);
  const labelEl = clusterEl.querySelector(".pele-cluster-label, .cluster-label, .xmr-cluster-title, text");
  return normalizeText(labelEl?.textContent);
}

function isInClusterTitleBand(clusterEl: Element, evt: MouseEvent): boolean {
  if ((evt.target as Element | null)?.closest(".pele-cluster-label, .cluster-label, .xmr-cluster-title")) {
    return true;
  }
  const rect = clusterEl.getBoundingClientRect();
  return evt.clientY - rect.top <= 38;
}

function parseEdgeEndpointsFromAttrs(
  groupEl: Element,
  pathEl: Element | undefined
): { fromId?: string; toId?: string } {
  const fromAttr =
    pathEl?.getAttribute("data-from") ?? groupEl.getAttribute("data-from") ?? undefined;
  const toAttr =
    pathEl?.getAttribute("data-to") ?? groupEl.getAttribute("data-to") ?? undefined;
  if (fromAttr && toAttr) {
    return { fromId: fromAttr, toId: toAttr };
  }

  const rawId = `${pathEl?.getAttribute("id") ?? ""} ${groupEl.getAttribute("id") ?? ""}`;
  // Match legacy Mermaid ID like L-A-B-0 or L_A_B_0
  const m = /\bL[-_]([A-Za-z0-9_-]+)[-_]([A-Za-z0-9_-]+)[-_]\d+\b/.exec(rawId);
  if (m) {
    return { fromId: m[1], toId: m[2] };
  }
  return {};
}

function getPathClientEndpoints(
  pathEl: Element
): { startX: number; startY: number; endX: number; endY: number } | null {
  const svgGeom = pathEl as unknown as SVGGeometryElement;
  if (typeof svgGeom.getTotalLength !== "function" || typeof svgGeom.getPointAtLength !== "function") {
    return null;
  }
  const ctm = (pathEl as unknown as SVGGraphicsElement).getScreenCTM?.();
  if (!ctm) return null;

  let len = 0;
  try {
    len = svgGeom.getTotalLength();
  } catch {
    return null;
  }
  if (!Number.isFinite(len) || len <= 0) return null;

  const p0 = svgGeom.getPointAtLength(0);
  const p1 = svgGeom.getPointAtLength(len);
  return {
    startX: p0.x * ctm.a + p0.y * ctm.c + ctm.e,
    startY: p0.x * ctm.b + p0.y * ctm.d + ctm.f,
    endX: p1.x * ctm.a + p1.y * ctm.c + ctm.e,
    endY: p1.x * ctm.b + p1.y * ctm.d + ctm.f
  };
}

function buildGraphBinding(ctx: DiagramContext): GraphDomBinding {
  const graph = parseFlowchartGraph(ctx.source);
  const nodeElsById = new Map<string, Element[]>();
  const elToNodeId = new WeakMap<Element, string>();
  const clusterElById = new Map<string, Element>();
  const elToCluster = new WeakMap<Element, { id: string; title: string }>();
  const boxes: Box2D[] = [];

  ctx.svgEl.querySelectorAll(".pele-node, .node").forEach((nodeEl) => {
    let nodeId = extractFlowchartNodeId(nodeEl);
    if (!nodeId || !graph.nodes.has(nodeId)) {
      const byText = findFlowchartNodeByLabelText(ctx.source, nodeEl.textContent ?? "");
      if (byText.status === "found" && byText.nodeId) {
        nodeId = byText.nodeId;
      }
    }
    if (!nodeId) return;

    elToNodeId.set(nodeEl, nodeId);
    const list = nodeElsById.get(nodeId) ?? [];
    list.push(nodeEl);
    nodeElsById.set(nodeId, list);

    const rect = nodeEl.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      boxes.push({
        id: nodeId,
        kind: "node",
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom
      });
    }
  });

  ctx.svgEl.querySelectorAll(".pele-cluster, .cluster").forEach((clusterEl) => {
    let clusterId =
      clusterEl.getAttribute("data-id") ?? clusterEl.getAttribute("data-cluster-id");
    const visibleTitle = getClusterLabelText(clusterEl);

    if (!clusterId || !graph.clusters.has(clusterId)) {
      const targetNorm = visibleTitle;
      const compactTarget = targetNorm.replace(/\s+/g, "");
      const matched: string[] = [];
      for (const c of graph.clusters.values()) {
        const cNorm = normalizeText(c.title);
        if (
          cNorm === targetNorm ||
          (compactTarget.length > 0 && cNorm.replace(/\s+/g, "") === compactTarget)
        ) {
          matched.push(c.id);
        }
      }
      if (matched.length === 1) {
        clusterId = matched[0];
      }
    }

    if (!clusterId) return;
    const title = graph.clusters.get(clusterId)?.title ?? visibleTitle;
    clusterElById.set(clusterId, clusterEl);
    elToCluster.set(clusterEl, { id: clusterId, title });

    const rect = clusterEl.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      boxes.push({
        id: clusterId,
        kind: "cluster",
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom
      });
    }
  });

  // Collect edge groups cleanly (supporting Pele .pele-edge, legacy .edgePath, or direct path.flowchart-link)
  const rawGroups = new Set<Element>();
  ctx.svgEl.querySelectorAll(".pele-edge, .edgePath").forEach((g) => rawGroups.add(g));
  ctx.svgEl.querySelectorAll("path.flowchart-link").forEach((p) => {
    const parentGroup = p.closest(".pele-edge, .edgePath");
    rawGroups.add(parentGroup ?? p);
  });

  const usedEdgeIndices = new Set<number>();
  const edgeBindings: EdgeDomBinding[] = [];

  for (const groupEl of rawGroups) {
    const pathEls =
      groupEl.tagName.toLowerCase() === "path"
        ? isMarkerPath(groupEl)
          ? []
          : [groupEl]
        : Array.from(groupEl.querySelectorAll("path")).filter((p) => !isMarkerPath(p));

    if (pathEls.length === 0) continue;

    const primaryPath = pathEls[0];
    injectEdgeHitTarget(groupEl, primaryPath);
    let { fromId, toId } = parseEdgeEndpointsFromAttrs(groupEl, primaryPath);

    if ((!fromId || !toId) && boxes.length > 0) {
      const pts = getPathClientEndpoints(primaryPath);
      if (pts) {
        const startBox = findNearestBox(pts.startX, pts.startY, boxes, 48);
        const endBox = findNearestBox(pts.endX, pts.endY, boxes, 48);
        if (!fromId && startBox) fromId = startBox.id;
        if (!toId && endBox) toId = endBox.id;
      }
    }

    let matchedEdgeIndex: number | undefined;
    if (fromId && toId) {
      const found = graph.edges.find(
        (e) => e.from === fromId && e.to === toId && !usedEdgeIndices.has(e.index)
      );
      if (found) {
        matchedEdgeIndex = found.index;
        usedEdgeIndices.add(found.index);
      } else {
        // Handle edge path direction reversal in some renderers
        const rev = graph.edges.find(
          (e) => e.from === toId && e.to === fromId && !usedEdgeIndices.has(e.index)
        );
        if (rev) {
          matchedEdgeIndex = rev.index;
          usedEdgeIndices.add(rev.index);
          fromId = rev.from;
          toId = rev.to;
        }
      }
    }

    edgeBindings.push({
      groupEl,
      pathEls,
      fromId,
      toId,
      edgeIndex: matchedEdgeIndex
    });
  }

  return {
    svgEl: ctx.svgEl,
    source: ctx.source,
    graph,
    nodeElsById,
    elToNodeId,
    clusterElById,
    elToCluster,
    edgeBindings
  };
}

export interface InteractionPluginOptions {
  readOnly?: boolean;
}

const CHROME_IGNORE_SELECTOR =
  ".xmr-toolbar, .xmr-inline-editor, .xmr-selection-bar, .xmr-fs-dock, .xmr-fs-header-pill, .xmr-fs-close-btn";

export class InteractionPlugin implements DiagramPlugin {
  readonly id = "interaction";
  readonly name = "Element interactions";
  readonly description =
    "Click nodes or subgraphs to trace upstream/downstream topology, hover edges to trace endpoints, and quick-edit/copy.";

  private readonly readOnly: boolean;

  constructor(options?: InteractionPluginOptions) {
    this.readOnly = Boolean(options?.readOnly);
  }

  onTransform(ctx: DiagramContext): void {
    if (this.readOnly || !getDiagramCapabilities(ctx.diagramType).supportsFocusCenter) return;
    const state = this.ensureState(ctx);
    ctx.registerToolbarItem({
      id: "focus-center-toggle",
      order: 25,
      render: (container) => {
        const syncFocusBtnUi = (targetBtn: HTMLButtonElement, isActive: boolean): void => {
          const tb = getMessages(ctx.settings.uiLanguage).toolbar;
          const label = isActive ? tb.focusCenterOn : tb.focusCenterOff;
          targetBtn.classList.toggle("is-active", isActive);
          targetBtn.title = label;
          targetBtn.setAttribute("aria-label", label);
          targetBtn.setAttribute("aria-pressed", String(isActive));
        };

        const btn = container.createEl("button", {
          cls: "xmr-toolbar-btn xmr-btn-icon-only",
          attr: { type: "button" }
        });
        btn.appendChild(createUiIcon("center"));
        syncFocusBtnUi(btn, Boolean(ctx.settings.focusCenterMode));
        btn.addEventListener("click", () => {
          const next = !ctx.settings.focusCenterMode;
          ctx.setGlobalSetting("focusCenterMode", next);
          if (next && state.focusLock && state.focusLock.targetEl.isConnected) {
            ctx.hostEl.dispatchEvent(
              new CustomEvent("xmr:focus-element", {
                detail: { element: state.focusLock.targetEl, forceCenter: true }
              })
            );
          }
        });
        state.focusModeBtnEl = btn;
      }
    });
  }

  onInteract(ctx: DiagramContext): void {
    const state = this.ensureState(ctx);
    let trackRaf: number | null = null;
    let trackUntil = 0;

    const getBinding = (): GraphDomBinding => {
      if (
        !state.binding ||
        state.binding.svgEl !== ctx.svgEl ||
        state.binding.source !== ctx.source
      ) {
        state.binding = buildGraphBinding(ctx);
      }
      return state.binding;
    };

    const clearHover = (): void => {
      if (state.hoveredNodeEl) {
        state.hoveredNodeEl.classList.remove("xmr-node-hover");
        state.hoveredNodeEl = null;
      }
      if (state.hoveredEdge) {
        state.hoveredEdge.groupEl.classList.remove("xmr-edge-hover");
        for (const p of state.hoveredEdge.pathEls) {
          p.classList.remove("xmr-edge-hover");
          if (!state.focusLock) {
            p.classList.remove("xmr-edge-flowing");
          }
        }
        state.hoveredEdge = null;
      }
      ctx.svgEl
        .querySelectorAll(
          ".xmr-node-hover, .xmr-edge-hover, .xmr-endpoint-hover, .xmr-hover-upstream, .xmr-hover-downstream, .xmr-hover-both"
        )
        .forEach((el) => {
          el.classList.remove(
            "xmr-node-hover",
            "xmr-edge-hover",
            "xmr-endpoint-hover",
            "xmr-hover-upstream",
            "xmr-hover-downstream",
            "xmr-hover-both"
          );
        });
      if (!state.focusLock) {
        ctx.svgEl.querySelectorAll(".xmr-edge-flowing").forEach((el) => {
          el.classList.remove("xmr-edge-flowing");
        });
      }
    };

    const clearPressed = (): void => {
      if (state.pressedNodeEl) {
        state.pressedNodeEl.classList.remove("xmr-node-pressed");
        state.pressedNodeEl = null;
      }
    };

    const clearPendingVisual = (): void => {
      if (state.pendingNodeEl) {
        state.pendingNodeEl.classList.remove("xmr-node-pending");
        state.pendingNodeEl = null;
      }
    };

    const dimUnrelatedEdgeLabels = (
      graph: FlowchartGraph,
      activeBindings: EdgeDomBinding[]
    ): void => {
      const activeBoxes: Box2D[] = [];
      const activeLabels = new Set<string>();
      for (const eb of activeBindings) {
        if (eb.edgeIndex !== undefined) {
          const lbl = normalizeText(graph.edges[eb.edgeIndex]?.label);
          if (lbl) activeLabels.add(lbl);
        }
        const rect = eb.pathEls[0]?.getBoundingClientRect();
        if (rect && (rect.width > 0 || rect.height > 0)) {
          activeBoxes.push({
            id: String(eb.edgeIndex ?? ""),
            kind: "node",
            left: rect.left,
            top: rect.top,
            right: rect.right,
            bottom: rect.bottom
          });
        }
      }

      ctx.svgEl.querySelectorAll(".pele-edge-label, .edgeLabel").forEach((labelEl) => {
        const parentEdge = labelEl.closest(".pele-edge, .edgePath");
        if (parentEdge && activeBindings.some((eb) => eb.groupEl === parentEdge)) {
          labelEl.classList.add("xmr-focus-edge-label");
          return;
        }
        const lblRect = labelEl.getBoundingClientRect();
        const cx = lblRect.left + lblRect.width / 2;
        const cy = lblRect.top + lblRect.height / 2;
        const nearActiveEdge = activeBoxes.some((b) => distancePointToBox(cx, cy, b) <= 28);
        const text = normalizeText(labelEl.textContent);
        const matchesLabel = text.length > 0 && activeLabels.has(text);
        if ((!nearActiveEdge && !matchesLabel) || (!nearActiveEdge && activeBindings.length === 0)) {
          labelEl.classList.add("xmr-focus-dimmed");
        } else {
          labelEl.classList.add("xmr-focus-edge-label");
        }
      });
    };

    const toggleFocusCenter = (targetEl: Element): void => {
      const next = !ctx.settings.focusCenterMode;
      ctx.setGlobalSetting("focusCenterMode", next);
      if (next && targetEl.isConnected) {
        ctx.hostEl.dispatchEvent(
          new CustomEvent("xmr:focus-element", {
            detail: { element: targetEl, forceCenter: true }
          })
        );
      }
    };

    const clearFocusLock = (): void => {
      if (trackRaf !== null) {
        window.cancelAnimationFrame(trackRaf);
        trackRaf = null;
      }
      state.focusLock = null;
      ctx.hostEl.classList.remove("xmr-has-selection");
      ctx.svgEl.classList.remove("xmr-focus-active");
      ctx.svgEl
        .querySelectorAll(
          ".xmr-focus-self, .xmr-focus-upstream, .xmr-focus-downstream, .xmr-focus-both, .xmr-focus-member, .xmr-focus-internal, .xmr-focus-cross, .xmr-focus-dimmed, .xmr-focus-edge-label, .xmr-edge-flowing"
        )
        .forEach((el) => el.classList.remove(...FOCUS_CLASSES));
      state.barController.hide();
    };

    const applyNodeFocus = (
      nodeId: string,
      nodeEl: Element,
      options?: { nudge?: boolean; forceGlide?: boolean }
    ): void => {
      const prevLock = state.focusLock;
      const shouldGlide =
        options?.forceGlide ?? (prevLock !== null && (prevLock.kind !== "node" || prevLock.id !== nodeId));

      clearHover();
      state.focusLock = { kind: "node", id: nodeId, targetEl: nodeEl };
      ctx.svgEl
        .querySelectorAll(
          ".xmr-focus-self, .xmr-focus-upstream, .xmr-focus-downstream, .xmr-focus-both, .xmr-focus-member, .xmr-focus-internal, .xmr-focus-cross, .xmr-focus-dimmed, .xmr-focus-edge-label, .xmr-edge-flowing"
        )
        .forEach((el) => el.classList.remove(...FOCUS_CLASSES));

      const binding = getBinding();
      const neighborhood = getNodeNeighborhood(binding.graph, nodeId, 1);

      ctx.hostEl.classList.add("xmr-has-selection");
      ctx.svgEl.classList.add("xmr-focus-active");

      const targetClusterMemberIds = new Set<string>();
      for (const id of neighborhood.upstreamNodeIds) {
        const cluster = binding.graph.clusters.get(id);
        if (cluster) {
          for (const memberId of cluster.nodeIds) {
            targetClusterMemberIds.add(memberId);
          }
        }
      }
      for (const id of neighborhood.downstreamNodeIds) {
        const cluster = binding.graph.clusters.get(id);
        if (cluster) {
          for (const memberId of cluster.nodeIds) {
            targetClusterMemberIds.add(memberId);
          }
        }
      }

      binding.nodeElsById.forEach((els, id) => {
        const inUp = neighborhood.upstreamNodeIds.has(id);
        const inDown = neighborhood.downstreamNodeIds.has(id);

        for (const el of els) {
          if (id === nodeId) {
            el.classList.add("xmr-focus-self");
          } else if (inUp && inDown) {
            el.classList.add("xmr-focus-both");
          } else if (inUp) {
            el.classList.add("xmr-focus-upstream");
          } else if (inDown) {
            el.classList.add("xmr-focus-downstream");
          } else if (targetClusterMemberIds.has(id)) {
            el.classList.add("xmr-focus-member");
          } else {
            el.classList.add("xmr-focus-dimmed");
          }
        }
      });

      const involvedClusterIds = new Set<string>();
      const selfCluster = binding.graph.nodes.get(nodeId)?.clusterId;
      if (selfCluster) involvedClusterIds.add(selfCluster);
      for (const id of neighborhood.upstreamNodeIds) {
        const cId = binding.graph.nodes.get(id)?.clusterId;
        if (cId) involvedClusterIds.add(cId);
      }
      for (const id of neighborhood.downstreamNodeIds) {
        const cId = binding.graph.nodes.get(id)?.clusterId;
        if (cId) involvedClusterIds.add(cId);
      }
      binding.clusterElById.forEach((el, cId) => {
        const inUp = neighborhood.upstreamNodeIds.has(cId);
        const inDown = neighborhood.downstreamNodeIds.has(cId);

        if (inUp && inDown) {
          el.classList.add("xmr-focus-both");
        } else if (inUp) {
          el.classList.add("xmr-focus-upstream");
        } else if (inDown) {
          el.classList.add("xmr-focus-downstream");
        } else if (!involvedClusterIds.has(cId)) {
          el.classList.add("xmr-focus-dimmed");
        }
      });

      const activeEdgeBindings: EdgeDomBinding[] = [];
      for (const eb of binding.edgeBindings) {
        const isIncoming =
          (eb.edgeIndex !== undefined && neighborhood.incomingEdgeIndices.has(eb.edgeIndex)) ||
          (eb.toId === nodeId && Boolean(eb.fromId));
        const isOutgoing =
          (eb.edgeIndex !== undefined && neighborhood.outgoingEdgeIndices.has(eb.edgeIndex)) ||
          (eb.fromId === nodeId && Boolean(eb.toId));

        if (isIncoming || isOutgoing) {
          const cls =
            isIncoming && isOutgoing
              ? "xmr-focus-both"
              : isIncoming
                ? "xmr-focus-upstream"
                : "xmr-focus-downstream";

          eb.groupEl.classList.add(cls);
          for (const p of eb.pathEls) {
            p.classList.add(cls, "xmr-edge-flowing");
          }
          activeEdgeBindings.push(eb);
        } else {
          eb.groupEl.classList.add("xmr-focus-dimmed");
        }
      }

      dimUnrelatedEdgeLabels(binding.graph, activeEdgeBindings);

      const labelText =
        binding.graph.nodes.get(nodeId)?.label ?? normalizeText(nodeEl.textContent);
      state.barController.show(
        ctx,
        nodeEl,
        {
          kind: "node",
          title: labelText || nodeId,
          focusCenterActive: ctx.settings.focusCenterMode,
          onCenterTarget: () => toggleFocusCenter(nodeEl),
          editLabel: this.readOnly ? undefined : getMessages(ctx.settings.uiLanguage).selectionBar.editNode,
          onEdit: this.readOnly
            ? undefined
            : () => {
                clearFocusLock();
                ctx.requestInlineEdit({
                  targetType: "node",
                  element: nodeEl,
                  id: nodeId
                });
              },
          copyText: labelText,
          onClose: clearFocusLock
        },
        { animateGlide: shouldGlide }
      );

      if (options?.nudge !== false) {
        ctx.hostEl.dispatchEvent(
          new CustomEvent("xmr:focus-element", {
            detail: { element: nodeEl, forceCenter: ctx.settings.focusCenterMode }
          })
        );
      }
    };

    const applyClusterFocus = (clusterId: string, clusterEl: Element, title: string): void => {
      const prevLock = state.focusLock;
      const shouldGlide =
        prevLock !== null && (prevLock.kind !== "cluster" || prevLock.id !== clusterId);

      clearHover();
      state.focusLock = { kind: "cluster", id: clusterId, targetEl: clusterEl };
      ctx.svgEl
        .querySelectorAll(
          ".xmr-focus-self, .xmr-focus-upstream, .xmr-focus-downstream, .xmr-focus-both, .xmr-focus-member, .xmr-focus-internal, .xmr-focus-cross, .xmr-focus-dimmed, .xmr-focus-edge-label, .xmr-edge-flowing"
        )
        .forEach((el) => el.classList.remove(...FOCUS_CLASSES));

      const binding = getBinding();
      const cn = getClusterNeighborhood(binding.graph, clusterId);

      ctx.hostEl.classList.add("xmr-has-selection");
      ctx.svgEl.classList.add("xmr-focus-active");

      binding.clusterElById.forEach((el, id) => {
        if (id === clusterId) {
          el.classList.add("xmr-focus-self");
        } else {
          el.classList.add("xmr-focus-dimmed");
        }
      });

      binding.nodeElsById.forEach((els, id) => {
        for (const el of els) {
          if (cn.memberNodeIds.has(id)) {
            el.classList.add("xmr-focus-member");
          } else if (cn.externalNodeIds.has(id)) {
            el.classList.add("xmr-focus-downstream");
          } else {
            el.classList.add("xmr-focus-dimmed");
          }
        }
      });

      const activeEdgeBindings: EdgeDomBinding[] = [];
      for (const eb of binding.edgeBindings) {
        const isInternal =
          eb.edgeIndex !== undefined && cn.internalEdgeIndices.has(eb.edgeIndex);
        const isCross =
          eb.edgeIndex !== undefined && cn.crossEdgeIndices.has(eb.edgeIndex);

        if (isInternal) {
          eb.groupEl.classList.add("xmr-focus-internal");
          activeEdgeBindings.push(eb);
        } else if (isCross) {
          eb.groupEl.classList.add("xmr-focus-cross");
          for (const p of eb.pathEls) {
            p.classList.add("xmr-focus-cross", "xmr-edge-flowing");
          }
          activeEdgeBindings.push(eb);
        } else {
          eb.groupEl.classList.add("xmr-focus-dimmed");
        }
      }

      dimUnrelatedEdgeLabels(binding.graph, activeEdgeBindings);

      state.barController.show(
        ctx,
        clusterEl,
        {
          kind: "cluster",
          title: title || clusterId,
          badge: getMessages(ctx.settings.uiLanguage).selectionBar.clusterBadge(
            cn.memberNodeIds.size,
            cn.crossEdgeIndices.size
          ),
          focusCenterActive: ctx.settings.focusCenterMode,
          onCenterTarget: () => toggleFocusCenter(clusterEl),
          editLabel: this.readOnly
            ? undefined
            : getMessages(ctx.settings.uiLanguage).selectionBar.editCluster,
          onEdit: this.readOnly
            ? undefined
            : () => {
                clearFocusLock();
                ctx.requestInlineEdit({
                  targetType: "cluster",
                  element: clusterEl,
                  id: clusterId,
                  visibleText: title
                });
              },
          copyText: title,
          onClose: clearFocusLock
        },
        { animateGlide: shouldGlide }
      );

      ctx.hostEl.dispatchEvent(
        new CustomEvent("xmr:focus-element", {
          detail: { element: clusterEl, forceCenter: ctx.settings.focusCenterMode }
        })
      );
    };

    const onMouseOver = (evt: MouseEvent): void => {
      if (ctx.getInteractionMode() === "editing" || ctx.getInteractionMode() === "panning") return;
      const target = evt.target as Element | null;
      if (!target || target.closest(CHROME_IGNORE_SELECTOR)) {
        clearHover();
        return;
      }

      const nodeEl = target.closest(".pele-node, .node");
      if (nodeEl && ctx.svgEl.contains(nodeEl)) {
        if (state.hoveredNodeEl === nodeEl) return;
        clearHover();
        state.hoveredNodeEl = nodeEl;
        nodeEl.classList.add("xmr-node-hover");

        if (ctx.settings.hoverHighlight && !state.focusLock && ctx.diagramType === "flowchart") {
          const binding = getBinding();
          const nodeId = binding.elToNodeId.get(nodeEl) ?? extractFlowchartNodeId(nodeEl);
          if (nodeId) {
            const oneHop = getNodeNeighborhood(binding.graph, nodeId, 1);

            binding.nodeElsById.forEach((els, id) => {
              if (id === nodeId) return;
              const isUp = oneHop.upstreamNodeIds.has(id);
              const isDown = oneHop.downstreamNodeIds.has(id);
              if (!isUp && !isDown) return;
              const hoverCls =
                isUp && isDown
                  ? "xmr-hover-both"
                  : isUp
                    ? "xmr-hover-upstream"
                    : "xmr-hover-downstream";
              for (const el of els) {
                el.classList.add(hoverCls);
              }
            });

            binding.clusterElById.forEach((el, cId) => {
              const isUp = oneHop.upstreamNodeIds.has(cId);
              const isDown = oneHop.downstreamNodeIds.has(cId);
              if (!isUp && !isDown) return;
              const hoverCls =
                isUp && isDown
                  ? "xmr-hover-both"
                  : isUp
                    ? "xmr-hover-upstream"
                    : "xmr-hover-downstream";
              el.classList.add(hoverCls);
            });

            for (const eb of binding.edgeBindings) {
              const isIn =
                (eb.edgeIndex !== undefined && oneHop.incomingEdgeIndices.has(eb.edgeIndex)) ||
                (eb.toId === nodeId && Boolean(eb.fromId));
              const isOut =
                (eb.edgeIndex !== undefined && oneHop.outgoingEdgeIndices.has(eb.edgeIndex)) ||
                (eb.fromId === nodeId && Boolean(eb.toId));
              if (!isIn && !isOut) continue;
              const hoverCls =
                isIn && isOut
                  ? "xmr-hover-both"
                  : isIn
                    ? "xmr-hover-upstream"
                    : "xmr-hover-downstream";
              eb.groupEl.classList.add(hoverCls);
              for (const p of eb.pathEls) {
                p.classList.add(hoverCls, "xmr-edge-flowing");
              }
            }
          }
        }
        return;
      }

      if (
        ctx.settings.hoverHighlight &&
        getDiagramCapabilities(ctx.diagramType).focusMode === "topology"
      ) {
        const edgeTarget = target.closest(
          ".pele-edge, .edgePath, path.flowchart-link, path.xmr-edge-hit-target"
        );
        if (edgeTarget && ctx.svgEl.contains(edgeTarget)) {
          const binding = getBinding();
          const parentGroup = edgeTarget.closest(".pele-edge, .edgePath");
          const eb = binding.edgeBindings.find(
            (b) =>
              b.groupEl === edgeTarget ||
              b.groupEl === parentGroup ||
              b.pathEls.includes(edgeTarget)
          );
          if (!eb || state.hoveredEdge === eb) return;
          clearHover();
          state.hoveredEdge = eb;
          eb.groupEl.classList.add("xmr-edge-hover");
          for (const p of eb.pathEls) {
            p.classList.add("xmr-edge-hover", "xmr-edge-flowing");
          }
          if (eb.fromId) {
            binding.nodeElsById
              .get(eb.fromId)
              ?.forEach((el) => el.classList.add("xmr-endpoint-hover"));
          }
          if (eb.toId) {
            binding.nodeElsById
              .get(eb.toId)
              ?.forEach((el) => el.classList.add("xmr-endpoint-hover"));
          }
          return;
        }
      }

      clearHover();
    };

    const onMouseLeave = (): void => {
      clearHover();
      clearPressed();
    };

    let downX = 0;
    let downY = 0;
    let downActive = false;

    const onPointerDown = (evt: PointerEvent): void => {
      if (evt.button !== 0 || ctx.getInteractionMode() === "editing") return;
      const target = evt.target as Element | null;
      if (target?.closest(CHROME_IGNORE_SELECTOR)) return;
      downActive = true;
      downX = evt.clientX;
      downY = evt.clientY;

      const nodeEl = target?.closest(".pele-node, .node");
      if (nodeEl && ctx.svgEl.contains(nodeEl)) {
        clearPressed();
        state.pressedNodeEl = nodeEl;
        nodeEl.classList.add("xmr-node-pressed");
      }
    };

    const onPointerMove = (evt: PointerEvent): void => {
      if (!downActive) return;
      if (Math.hypot(evt.clientX - downX, evt.clientY - downY) > 4) {
        clearPressed();
        state.disambiguator.cancel();
        clearPendingVisual();
      }
    };

    const onPointerUp = (evt: PointerEvent): void => {
      clearPressed();
      if (!downActive) return;
      downActive = false;
      if (ctx.getInteractionMode() === "editing") return;
      if (Math.hypot(evt.clientX - downX, evt.clientY - downY) > 4) {
        state.disambiguator.cancel();
        clearPendingVisual();
        return;
      }

      const target = evt.target as Element | null;
      if (!target || target.closest(CHROME_IGNORE_SELECTOR)) {
        return;
      }

      if (ctx.diagramType !== "flowchart") return;

      const nodeEl = target.closest(".pele-node, .node");
      if (nodeEl && ctx.svgEl.contains(nodeEl)) {
        const binding = getBinding();
        const nodeId = binding.elToNodeId.get(nodeEl) ?? extractFlowchartNodeId(nodeEl);
        if (!nodeId) return;
        state.disambiguator.registerTap(`node:${nodeId}`, {
          onImmediateAck: () => {
            clearPendingVisual();
            state.pendingNodeEl = nodeEl;
            nodeEl.classList.add("xmr-node-pending");
          },
          onSingleCommit: () => {
            clearPendingVisual();
            if (ctx.getInteractionMode() === "editing") return;
            if (state.focusLock?.kind === "node" && state.focusLock.id === nodeId) {
              clearFocusLock();
            } else {
              applyNodeFocus(nodeId, nodeEl, { nudge: true });
            }
          },
          onDoubleDetected: () => {
            clearPendingVisual();
          }
        });
        return;
      }

      const edgeLabelEl = target.closest(".pele-edge-label, .edgeLabel");
      if (edgeLabelEl && ctx.svgEl.contains(edgeLabelEl)) {
        state.disambiguator.cancel();
        clearPendingVisual();
        return;
      }

      const clusterEl = target.closest(".pele-cluster, .cluster");
      if (clusterEl && ctx.svgEl.contains(clusterEl) && isInClusterTitleBand(clusterEl, evt)) {
        const binding = getBinding();
        const info = binding.elToCluster.get(clusterEl);
        if (info) {
          state.disambiguator.registerTap(`cluster:${info.id}`, {
            onSingleCommit: () => {
              clearPendingVisual();
              if (ctx.getInteractionMode() === "editing") return;
              if (state.focusLock?.kind === "cluster" && state.focusLock.id === info.id) {
                clearFocusLock();
              } else {
                applyClusterFocus(info.id, clusterEl, info.title);
              }
            },
            onDoubleDetected: () => {
              clearPendingVisual();
            }
          });
          return;
        }
      }

      state.disambiguator.reset();
      clearPendingVisual();
      if (state.focusLock) {
        clearFocusLock();
      }
    };

    const onKeyDown = (evt: KeyboardEvent): void => {
      if (
        !state.focusLock ||
        ctx.getInteractionMode() === "editing" ||
        ctx.getInteractionMode() === "fullscreen"
      ) {
        return;
      }
      const activeTag = (document.activeElement as HTMLElement | null)?.tagName;
      if (
        activeTag === "INPUT" ||
        activeTag === "TEXTAREA" ||
        (document.activeElement as HTMLElement | null)?.isContentEditable
      ) {
        return;
      }

      if (evt.key === "Escape") {
        if (!this.readOnly) {
          clearFocusLock();
        }
        return;
      }

      if (state.focusLock.kind !== "node") return;
      const currentLock = state.focusLock;

      if (!this.readOnly && (evt.key === "e" || evt.key === "E" || evt.key === "Enter")) {
        evt.preventDefault();
        const targetEl = currentLock.targetEl;
        const targetId = currentLock.id;
        clearFocusLock();
        ctx.requestInlineEdit({
          targetType: "node",
          element: targetEl,
          id: targetId
        });
        return;
      }

      if (
        evt.key === "ArrowLeft" ||
        evt.key === "ArrowUp" ||
        evt.key === "ArrowRight" ||
        evt.key === "ArrowDown"
      ) {
        const binding = getBinding();
        const oneHop = getNodeNeighborhood(binding.graph, currentLock.id, 1);
        const rawCandidates =
          evt.key === "ArrowLeft" || evt.key === "ArrowUp"
            ? Array.from(oneHop.upstreamNodeIds)
            : Array.from(oneHop.downstreamNodeIds);
        const candidates = rawCandidates.filter(
          (id) => (binding.nodeElsById.get(id)?.length ?? 0) > 0
        );
        if (candidates.length === 0) return;
        const nextId = candidates[0];
        const nextEl = binding.nodeElsById.get(nextId)?.[0];
        if (!nextEl) return;
        evt.preventDefault();
        applyNodeFocus(nextId, nextEl, {
          nudge: true,
          forceGlide: true
        });
      }
    };

    const onDblClickEdit = (): void => {
      state.disambiguator.reset();
      clearPendingVisual();
      clearPressed();
    };

    const onEditStartOrRequest = (): void => {
      state.disambiguator.reset();
      clearPendingVisual();
      clearPressed();
      if (state.focusLock) {
        clearFocusLock();
      }
    };

    const onSettingsChanged = (): void => {
      const active = Boolean(ctx.settings.focusCenterMode);
      if (state.focusModeBtnEl && state.focusModeBtnEl.isConnected) {
        const tb = getMessages(ctx.settings.uiLanguage).toolbar;
        const label = active ? tb.focusCenterOn : tb.focusCenterOff;
        state.focusModeBtnEl.classList.toggle("is-active", active);
        state.focusModeBtnEl.title = label;
        state.focusModeBtnEl.setAttribute("aria-label", label);
        state.focusModeBtnEl.setAttribute("aria-pressed", String(active));
      }
      state.barController.setFocusCenterActive(active, ctx.settings.uiLanguage);
    };

    const onViewportTransform = (): void => {
      if (!state.focusLock) return;
      const targetEl = state.focusLock.targetEl;
      const animating = ctx.canvasEl.classList.contains("is-animating");
      if (animating) {
        trackUntil = Math.max(trackUntil, performance.now() + 260);
      }
      if (trackRaf !== null) return;
      const step = (): void => {
        trackRaf = null;
        if (!state.focusLock || state.focusLock.targetEl !== targetEl || !targetEl.isConnected) {
          return;
        }
        state.barController.reposition(ctx, targetEl);
        if (ctx.canvasEl.classList.contains("is-animating") && performance.now() < trackUntil) {
          trackRaf = window.requestAnimationFrame(step);
        }
      };
      trackRaf = window.requestAnimationFrame(step);
    };

    ctx.stageEl.addEventListener("mouseover", onMouseOver);
    ctx.stageEl.addEventListener("mouseleave", onMouseLeave);
    ctx.stageEl.addEventListener("pointerdown", onPointerDown, { capture: true });
    ctx.stageEl.addEventListener("pointermove", onPointerMove);
    ctx.stageEl.addEventListener("pointerup", onPointerUp);
    ctx.stageEl.addEventListener("pointercancel", clearPressed);
    ctx.hostEl.addEventListener("xmr:dblclick-edit", onDblClickEdit);
    ctx.hostEl.addEventListener("xmr:editing-start", onEditStartOrRequest);
    ctx.hostEl.addEventListener("xmr:edit-request", onEditStartOrRequest);
    ctx.hostEl.addEventListener("xmr:clear-focus", clearFocusLock);
    ctx.hostEl.addEventListener("xmr:settings-changed", onSettingsChanged);
    ctx.hostEl.addEventListener("xmr:viewport-transform", onViewportTransform);
    window.addEventListener("keydown", onKeyDown);

    ctx.addCleanup(() => {
      if (trackRaf !== null) {
        window.cancelAnimationFrame(trackRaf);
        trackRaf = null;
      }
      ctx.stageEl.removeEventListener("mouseover", onMouseOver);
      ctx.stageEl.removeEventListener("mouseleave", onMouseLeave);
      ctx.stageEl.removeEventListener("pointerdown", onPointerDown, { capture: true });
      ctx.stageEl.removeEventListener("pointermove", onPointerMove);
      ctx.stageEl.removeEventListener("pointerup", onPointerUp);
      ctx.stageEl.removeEventListener("pointercancel", clearPressed);
      ctx.hostEl.removeEventListener("xmr:dblclick-edit", onDblClickEdit);
      ctx.hostEl.removeEventListener("xmr:editing-start", onEditStartOrRequest);
      ctx.hostEl.removeEventListener("xmr:edit-request", onEditStartOrRequest);
      ctx.hostEl.removeEventListener("xmr:clear-focus", clearFocusLock);
      ctx.hostEl.removeEventListener("xmr:settings-changed", onSettingsChanged);
      ctx.hostEl.removeEventListener("xmr:viewport-transform", onViewportTransform);
      window.removeEventListener("keydown", onKeyDown);
      state.disambiguator.reset();
      state.focusModeBtnEl = null;
      clearPendingVisual();
      clearPressed();
      clearHover();
      clearFocusLock();
      state.barController.destroy();
      ctx.svgEl.querySelectorAll(".xmr-edge-hit-target").forEach((el) => el.remove());
    });
  }

  onDestroy(ctx: DiagramContext): void {
    ctx.hostEl.classList.remove("xmr-has-selection");
    ctx.svgEl.classList.remove("xmr-focus-active");
    ctx.svgEl
      .querySelectorAll(
        ".xmr-node-hover, .xmr-node-pressed, .xmr-node-pending, .xmr-edge-hover, .xmr-endpoint-hover, .xmr-hover-upstream, .xmr-hover-downstream, .xmr-hover-both, .xmr-focus-self, .xmr-focus-upstream, .xmr-focus-downstream, .xmr-focus-both, .xmr-focus-member, .xmr-focus-internal, .xmr-focus-cross, .xmr-focus-dimmed, .xmr-focus-edge-label, .xmr-edge-flowing"
      )
      .forEach((el) => el.classList.remove(...FOCUS_CLASSES, ...HOVER_CLASSES));
    ctx.svgEl.querySelectorAll(".xmr-edge-hit-target").forEach((el) => el.remove());
    const state = ctx.getPluginState<InteractionState>(STATE_KEY);
    if (state) {
      state.focusModeBtnEl = null;
      state.disambiguator.reset();
      state.barController.destroy();
    }
    ctx.hostEl.querySelector(".xmr-selection-bar")?.remove();
  }

  private ensureState(ctx: DiagramContext): InteractionState {
    let state = ctx.getPluginState<InteractionState>(STATE_KEY);
    if (!state) {
      state = {
        binding: null,
        focusLock: null,
        hoveredNodeEl: null,
        hoveredEdge: null,
        pressedNodeEl: null,
        pendingNodeEl: null,
        focusModeBtnEl: null,
        disambiguator: new ClickDisambiguator(190),
        barController: new SelectionBarController()
      };
      ctx.setPluginState(STATE_KEY, state);
    }
    return state;
  }
}
