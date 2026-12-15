import {
  distancePointToBox,
  findNearestBox,
  parseFlowchartGraph,
  type Box2D
} from "../../core/graph-topology.ts";
import type { DiagramContext, DiagramPlugin } from "../../core/types.ts";
import { getMessages } from "../../i18n/index.ts";
import { resolveEffectivePresetId, type StyleRegistry } from "../../styles/composer.ts";
import {
  extractFlowchartNodeId,
  findFlowchartNodeByLabelText
} from "../inline-edit/dialects/flowchart.ts";
import { computeClusterLabelPlan, estimateTextWidthFallback } from "./cluster-layout.ts";
import { getThemeDecorationStrategy } from "./diagram-theme-strategy.ts";
import {
  assignActorColumnIndices,
  isVerticalLifelineCoords,
  isVerticalLifelinePathD
} from "./sequence-layout.ts";

interface ClusterLabelSnapshot {
  clusterEl: Element;
  kind: "svg-text" | "foreign-object";
  wrapperEl: Element | null;
  origWrapperTransform: string | null;
  textEl?: SVGTextElement;
  origX?: string | null;
  origY?: string | null;
  origAnchor?: string | null;
  origBaseline?: string | null;
  origStyle?: string | null;
  origChildNodes?: Node[];
  foEl?: SVGForeignObjectElement;
  origFoX?: string | null;
  origFoY?: string | null;
  origFoWidth?: string | null;
  origFoHeight?: string | null;
  foInnerEl?: HTMLElement | null;
  origInnerStyle?: string | null;
  origInnerTitle?: string | null;
}

interface GeometrySnapshot {
  svgEl: SVGSVGElement;
  rectRadii: Array<{ el: SVGRectElement; rx: string | null; ry: string | null }>;
  clusterRadii: Array<{ el: SVGRectElement; rx: string | null; ry: string | null }>;
  edgeLabelRadii: Array<{ el: SVGRectElement; rx: string | null; ry: string | null }>;
  sequenceRadii: Array<{ el: SVGRectElement; rx: string | null; ry: string | null }>;
  decisionNodes: Element[];
  stickyStrips: Element[];
  roleTaggedNodes: Element[];
  stickyTaggedNodes: Element[];
  colorTaggedEdges: Element[];
  sequenceTaggedEls: Element[];
  clusterLabels: ClusterLabelSnapshot[];
}

const SNAPSHOT_KEY = "theme:geometry-snapshot";
const PELE_VARS_KEY = "theme:applied-pele-vars";
const SVG_NS = "http://www.w3.org/2000/svg";

function isMarkerPath(el: Element): boolean {
  return (
    Boolean(el.closest("marker, defs")) ||
    el.classList.contains("arrowMarkerPath") ||
    el.classList.contains("pele-marker") ||
    el.classList.contains("xmr-edge-hit-target")
  );
}

function getPathEndpoints(
  pathEl: Element
): { startX: number; startY: number; endX: number; endY: number } | null {
  const geom = pathEl as unknown as SVGGeometryElement;
  if (typeof geom.getTotalLength !== "function" || typeof geom.getPointAtLength !== "function") {
    return null;
  }
  const ctm = (pathEl as unknown as SVGGraphicsElement).getScreenCTM?.();
  if (!ctm) return null;
  let len = 0;
  try {
    len = geom.getTotalLength();
  } catch {
    return null;
  }
  if (!Number.isFinite(len) || len <= 0) return null;
  const p0 = geom.getPointAtLength(0);
  const p1 = geom.getPointAtLength(len);
  return {
    startX: p0.x * ctm.a + p0.y * ctm.c + ctm.e,
    startY: p0.x * ctm.b + p0.y * ctm.d + ctm.f,
    endX: p1.x * ctm.a + p1.y * ctm.c + ctm.e,
    endY: p1.x * ctm.b + p1.y * ctm.d + ctm.f
  };
}

export class ThemePlugin implements DiagramPlugin {
  readonly id = "theme";
  readonly name = "Visual themes";
  readonly description = "Applies composable palette, geometry, canvas pattern, and typography atoms.";

  private readonly registry: StyleRegistry;

  constructor(registry: StyleRegistry) {
    this.registry = registry;
  }

  onTransform(ctx: DiagramContext): void {
    const modeDefaultPresetId = resolveEffectivePresetId({
      defaultPresetId: ctx.settings.presetId,
      colorMode: ctx.colorMode,
      autoSignalDarkInDarkMode: ctx.settings.autoSignalDarkInDarkMode
    });
    const presetId = resolveEffectivePresetId({
      defaultPresetId: ctx.settings.presetId,
      colorMode: ctx.colorMode,
      autoSignalDarkInDarkMode: ctx.settings.autoSignalDarkInDarkMode,
      presetOverrideId: ctx.presetOverrideId
    });
    const atomOverrides = ctx.settings.enableAtomOverrides ? ctx.settings.atomOverrides : undefined;
    const resolved = this.registry.resolve(presetId, ctx.colorMode, atomOverrides);
    ctx.resolvedStyle = resolved;

    const vars = this.registry.toCssVariables(resolved);
    ctx.hostEl.setCssProps(vars);

    const peleVars: Record<string, string> = {};
    for (const [prop, value] of Object.entries(vars)) {
      if (prop.startsWith("--pele-")) {
        peleVars[prop] = value;
      }
    }
    const peleTargets = new Set<HTMLElement | SVGSVGElement>([ctx.mermaidEl, ctx.svgEl]);
    const peleWrapper = ctx.svgEl.closest<HTMLElement>(".pele");
    if (peleWrapper) {
      peleTargets.add(peleWrapper);
    }
    for (const target of peleTargets) {
      target.setCssProps(peleVars);
    }
    ctx.setPluginState(PELE_VARS_KEY, Object.keys(peleVars));

    ctx.hostEl.classList.add("xmr-theme-enabled");
    ctx.hostEl.dataset.xmrPreset = resolved.presetId;
    ctx.hostEl.dataset.xmrColorMode = resolved.mode;
    ctx.hostEl.dataset.xmrPattern = resolved.canvas.pattern;
    ctx.hostEl.dataset.xmrShadow = resolved.geometry.nodeShadow;
    ctx.hostEl.dataset.xmrDiagramType = ctx.diagramType;

    this.applySvgGeometryTouches(
      ctx,
      resolved.presetId,
      resolved.geometry.nodeRadius,
      resolved.geometry.clusterRadius
    );

    ctx.registerToolbarItem({
      id: "theme-preset",
      order: 10,
      render: (container) => {
        const switchLabel = getMessages(ctx.settings.uiLanguage).toolbar.switchPreset;
        const select = container.createEl("select", {
          cls: "xmr-toolbar-select",
          attr: {
            title: switchLabel,
            "aria-label": switchLabel
          }
        });

        for (const preset of this.registry.listPresets()) {
          const option = select.createEl("option", {
            text: preset.name,
            attr: { value: preset.id }
          });
          if (preset.id === resolved.presetId) {
            option.selected = true;
          }
        }

        select.addEventListener("change", () => {
          const nextOverride = select.value === modeDefaultPresetId ? null : select.value;
          ctx.presetOverrideId = nextOverride;
          ctx.savePersistedState({ presetOverrideId: nextOverride });
          ctx.requestRefresh();
        });
      }
    });
  }

  onDestroy(ctx: DiagramContext): void {
    ctx.hostEl.classList.remove("xmr-theme-enabled");
    delete ctx.hostEl.dataset.xmrPreset;
    delete ctx.hostEl.dataset.xmrColorMode;
    delete ctx.hostEl.dataset.xmrPattern;
    delete ctx.hostEl.dataset.xmrShadow;
    delete ctx.hostEl.dataset.xmrDiagramType;

    const appliedPeleKeys = ctx.getPluginState<string[]>(PELE_VARS_KEY);
    if (appliedPeleKeys && appliedPeleKeys.length > 0) {
      const clearProps: Record<string, string> = {};
      for (const prop of appliedPeleKeys) {
        clearProps[prop] = "";
      }
      const peleTargets = new Set<HTMLElement | SVGSVGElement>([ctx.mermaidEl, ctx.svgEl]);
      const peleWrapper = ctx.svgEl.closest<HTMLElement>(".pele");
      if (peleWrapper) {
        peleTargets.add(peleWrapper);
      }
      for (const target of peleTargets) {
        target.setCssProps(clearProps);
      }
      ctx.setPluginState(PELE_VARS_KEY, []);
    }

    const snapshot = ctx.getPluginState<GeometrySnapshot>(SNAPSHOT_KEY);
    if (snapshot) {
      this.clearDecorations(snapshot);
      for (const item of snapshot.rectRadii) {
        if (item.rx === null) item.el.removeAttribute("rx");
        else item.el.setAttribute("rx", item.rx);
        if (item.ry === null) item.el.removeAttribute("ry");
        else item.el.setAttribute("ry", item.ry);
      }
      for (const item of snapshot.clusterRadii) {
        if (item.rx === null) item.el.removeAttribute("rx");
        else item.el.setAttribute("rx", item.rx);
        if (item.ry === null) item.el.removeAttribute("ry");
        else item.el.setAttribute("ry", item.ry);
      }
      for (const item of snapshot.sequenceRadii) {
        if (item.rx === null) item.el.removeAttribute("rx");
        else item.el.setAttribute("rx", item.rx);
        if (item.ry === null) item.el.removeAttribute("ry");
        else item.el.setAttribute("ry", item.ry);
      }
      for (const node of snapshot.decisionNodes) {
        node.removeAttribute("data-xmr-role");
      }
    }
  }

  private clearDecorations(snapshot: GeometrySnapshot): void {
    for (const el of snapshot.stickyStrips) {
      el.remove();
    }
    snapshot.stickyStrips.length = 0;

    for (const el of snapshot.stickyTaggedNodes) {
      el.removeAttribute("data-xmr-sticky");
    }
    snapshot.stickyTaggedNodes.length = 0;

    for (const el of snapshot.colorTaggedEdges) {
      el.removeAttribute("data-xmr-edge-color");
      el.removeAttribute("data-xmr-edge-role");
    }
    snapshot.colorTaggedEdges.length = 0;

    for (const el of snapshot.sequenceTaggedEls) {
      el.removeAttribute("data-xmr-seq");
    }
    snapshot.sequenceTaggedEls.length = 0;

    for (const item of snapshot.edgeLabelRadii) {
      if (item.rx === null) item.el.removeAttribute("rx");
      else item.el.setAttribute("rx", item.rx);
      if (item.ry === null) item.el.removeAttribute("ry");
      else item.el.setAttribute("ry", item.ry);
    }

    for (const el of snapshot.roleTaggedNodes) {
      el.removeAttribute("data-xmr-role");
    }
    snapshot.roleTaggedNodes.length = 0;

    for (const item of snapshot.clusterLabels) {
      item.clusterEl.removeAttribute("data-xmr-full-title");
      if (item.wrapperEl) {
        item.wrapperEl.removeAttribute("data-xmr-full-title");
        if (item.origWrapperTransform === null) {
          item.wrapperEl.removeAttribute("transform");
        } else {
          item.wrapperEl.setAttribute("transform", item.origWrapperTransform);
        }
      }

      if (item.kind === "svg-text" && item.textEl) {
        const t = item.textEl;
        t.classList.remove(
          "xmr-cluster-title",
          "xmr-cluster-title-tight",
          "xmr-cluster-title-truncated",
          "xmr-cluster-title-sized"
        );
        t.removeAttribute("data-xmr-full-title");
        if (item.origX === null || item.origX === undefined) t.removeAttribute("x");
        else t.setAttribute("x", item.origX);
        if (item.origY === null || item.origY === undefined) t.removeAttribute("y");
        else t.setAttribute("y", item.origY);
        if (item.origAnchor === null || item.origAnchor === undefined) {
          t.removeAttribute("text-anchor");
        } else {
          t.setAttribute("text-anchor", item.origAnchor);
        }
        if (item.origBaseline === null || item.origBaseline === undefined) {
          t.removeAttribute("dominant-baseline");
        } else {
          t.setAttribute("dominant-baseline", item.origBaseline);
        }
        if (item.origStyle === null || item.origStyle === undefined) {
          t.removeAttribute("style");
        } else {
          t.setAttribute("style", item.origStyle);
        }
        if (item.origChildNodes) {
          t.replaceChildren(...item.origChildNodes.map((node) => node.cloneNode(true)));
        }
      } else if (item.kind === "foreign-object" && item.foEl) {
        const fo = item.foEl;
        if (item.origFoX === null || item.origFoX === undefined) fo.removeAttribute("x");
        else fo.setAttribute("x", item.origFoX);
        if (item.origFoY === null || item.origFoY === undefined) fo.removeAttribute("y");
        else fo.setAttribute("y", item.origFoY);
        if (item.origFoWidth === null || item.origFoWidth === undefined) {
          fo.removeAttribute("width");
        } else {
          fo.setAttribute("width", item.origFoWidth);
        }
        if (item.origFoHeight === null || item.origFoHeight === undefined) {
          fo.removeAttribute("height");
        } else {
          fo.setAttribute("height", item.origFoHeight);
        }
        if (item.foInnerEl) {
          item.foInnerEl.classList.remove("xmr-cluster-fo-fit");
          item.foInnerEl.removeAttribute("data-xmr-lines");
          if (item.origInnerStyle === null || item.origInnerStyle === undefined) {
            item.foInnerEl.removeAttribute("style");
          } else {
            item.foInnerEl.setAttribute("style", item.origInnerStyle);
          }
          if (item.origInnerTitle === null || item.origInnerTitle === undefined) {
            item.foInnerEl.removeAttribute("title");
          } else {
            item.foInnerEl.setAttribute("title", item.origInnerTitle);
          }
        }
      }
    }
    snapshot.clusterLabels.length = 0;
  }

  private applySvgGeometryTouches(
    ctx: DiagramContext,
    presetId: string,
    nodeRadius: number,
    clusterRadius: number
  ): void {
    const strategy = getThemeDecorationStrategy(ctx.diagramType);
    let snapshot = ctx.getPluginState<GeometrySnapshot>(SNAPSHOT_KEY);
    if (!snapshot || snapshot.svgEl !== ctx.svgEl) {
      snapshot = {
        svgEl: ctx.svgEl,
        rectRadii: [],
        clusterRadii: [],
        edgeLabelRadii: [],
        sequenceRadii: [],
        decisionNodes: [],
        stickyStrips: [],
        roleTaggedNodes: [],
        stickyTaggedNodes: [],
        colorTaggedEdges: [],
        sequenceTaggedEls: [],
        clusterLabels: []
      };

      if (strategy.applyNodeRectRadius) {
        ctx.svgEl
          .querySelectorAll<SVGRectElement>(
            ".pele-node rect, .node rect, .statediagram-state rect.basic"
          )
          .forEach((rect) => {
            if (rect.classList.contains("xmr-sticky-strip")) return;
            if (rect.classList.contains("er") || rect.classList.contains("task")) return;
            if (rect.closest(".er, .quadrants")) return;
            const w = Number.parseFloat(rect.getAttribute("width") ?? "0");
            const h = Number.parseFloat(rect.getAttribute("height") ?? "0");
            const existingRx = Number.parseFloat(rect.getAttribute("rx") ?? "0");
            // Skip pill/circle shapes whose radius is already ~half of height
            if (h > 0 && existingRx >= h * 0.42 && w > 0) {
              return;
            }
            snapshot!.rectRadii.push({
              el: rect,
              rx: rect.getAttribute("rx"),
              ry: rect.getAttribute("ry")
            });
          });
      }

      ctx.svgEl.querySelectorAll<SVGRectElement>(".pele-cluster rect, .cluster rect").forEach((rect) => {
        snapshot!.clusterRadii.push({
          el: rect,
          rx: rect.getAttribute("rx"),
          ry: rect.getAttribute("ry")
        });
      });

      ctx.svgEl
        .querySelectorAll<SVGRectElement>(".pele-edge-label rect, .edgeLabel rect")
        .forEach((rect) => {
          snapshot!.edgeLabelRadii.push({
            el: rect,
            rx: rect.getAttribute("rx"),
            ry: rect.getAttribute("ry")
          });
        });

      ctx.svgEl.querySelectorAll(".pele-node, .node").forEach((node) => {
        if (ctx.diagramType === "flowchart" && node.querySelector("polygon")) {
          snapshot!.decisionNodes.push(node);
        }
      });

      if (ctx.diagramType === "sequence" || ctx.svgEl.classList.contains("pele-sequence")) {
        ctx.svgEl
          .querySelectorAll<SVGRectElement>(
            "rect.actor, rect.note, .pele-actor rect, .pele-note rect"
          )
          .forEach((rect) => {
            if (rect.classList.contains("xmr-sticky-strip")) return;
            const w = Number.parseFloat(rect.getAttribute("width") ?? "0");
            const h = Number.parseFloat(rect.getAttribute("height") ?? "0");
            const existingRx = Number.parseFloat(rect.getAttribute("rx") ?? "0");
            if (h > 0 && existingRx >= h * 0.42 && w > 0) return;
            snapshot!.sequenceRadii.push({
              el: rect,
              rx: rect.getAttribute("rx"),
              ry: rect.getAttribute("ry")
            });
          });
      }

      ctx.setPluginState(SNAPSHOT_KEY, snapshot);
    }

    this.clearDecorations(snapshot);

    for (const item of snapshot.rectRadii) {
      item.el.setAttribute("rx", String(nodeRadius));
      item.el.setAttribute("ry", String(nodeRadius));
    }

    for (const item of snapshot.clusterRadii) {
      item.el.setAttribute("rx", String(clusterRadius));
      item.el.setAttribute("ry", String(clusterRadius));
    }

    for (const item of snapshot.sequenceRadii) {
      item.el.setAttribute("rx", String(nodeRadius));
      item.el.setAttribute("ry", String(nodeRadius));
    }

    for (const node of snapshot.decisionNodes) {
      node.setAttribute("data-xmr-role", "decision");
    }

    // Flowchart strips and cluster repositioning obscure ER rows and composite states.
    if (ctx.diagramType === "flowchart") {
      this.applyPresetDecorations(ctx, presetId, snapshot);
      this.applyClusterLabelLayout(ctx, snapshot);
    } else if (ctx.diagramType === "sequence" || ctx.svgEl.classList.contains("pele-sequence")) {
      this.applySequenceDecorations(ctx, presetId, snapshot);
    }
  }

  private resolveDomNodeId(ctx: DiagramContext, nodeEl: Element): string | null {
    const direct = extractFlowchartNodeId(nodeEl);
    if (direct) return direct;
    const byLabel = findFlowchartNodeByLabelText(ctx.source, nodeEl.textContent ?? "");
    return byLabel.status === "found" ? byLabel.nodeId ?? null : null;
  }

  private injectStickyStrip(rect: SVGRectElement, snapshot: GeometrySnapshot): void {
    if (rect.getAttribute("style")?.includes("fill")) return;
    const w =
      Number.parseFloat(rect.getAttribute("width") ?? "0") || rect.width?.baseVal?.value || 0;
    const h =
      Number.parseFloat(rect.getAttribute("height") ?? "0") || rect.height?.baseVal?.value || 0;
    if (w <= 0 || h <= 0) return;

    const existingRx = Number.parseFloat(rect.getAttribute("rx") ?? "0");
    if (existingRx >= h * 0.42) return;

    const x = rect.hasAttribute("x")
      ? Number.parseFloat(rect.getAttribute("x") ?? "0")
      : (rect.x?.baseVal?.value ?? -w / 2);
    const y = rect.hasAttribute("y")
      ? Number.parseFloat(rect.getAttribute("y") ?? "0")
      : (rect.y?.baseVal?.value ?? -h / 2);

    const strip = document.createElementNS(SVG_NS, "rect");
    strip.classList.add("xmr-sticky-strip");
    strip.setAttribute("pointer-events", "none");
    strip.setAttribute("x", String(x + 0.5));
    strip.setAttribute("y", String(y + 3));
    strip.setAttribute("width", "4.2");
    strip.setAttribute("height", String(Math.max(4, h - 6)));
    strip.setAttribute("rx", "2.1");
    strip.setAttribute("ry", "2.1");
    rect.insertAdjacentElement("afterend", strip);
    snapshot.stickyStrips.push(strip);
  }

  private applySequenceDecorations(
    ctx: DiagramContext,
    presetId: string,
    snapshot: GeometrySnapshot
  ): void {
    // 1. Tag vertical lifelines across both Legacy Mermaid (.actor-line) and Obsidian Pele
    const lifelineSet = new Set<Element>();
    ctx.svgEl.querySelectorAll(".actor-line, .pele-lifeline").forEach((el) => lifelineSet.add(el));

    ctx.svgEl.querySelectorAll("line, path").forEach((el) => {
      if (lifelineSet.has(el)) return;
      if (
        el.closest(
          "defs, marker, .pele-marker, .arrowMarkerPath, .xmr-edge-hit-target, .pele-node, .pele-actor, .pele-edge, .pele-note, .pele-block, .note"
        ) ||
        el.classList.contains("loopLine") ||
        el.classList.contains("messageLine0") ||
        el.classList.contains("messageLine1") ||
        el.hasAttribute("marker-end") ||
        el.hasAttribute("marker-start")
      ) {
        return;
      }

      if (el.tagName.toLowerCase() === "line") {
        const x1 = Number.parseFloat(el.getAttribute("x1") ?? "");
        const y1 = Number.parseFloat(el.getAttribute("y1") ?? "");
        const x2 = Number.parseFloat(el.getAttribute("x2") ?? "");
        const y2 = Number.parseFloat(el.getAttribute("y2") ?? "");
        if (isVerticalLifelineCoords(x1, y1, x2, y2)) {
          lifelineSet.add(el);
        }
      } else {
        const d = el.getAttribute("d") ?? "";
        if (isVerticalLifelinePathD(d)) {
          lifelineSet.add(el);
        }
      }
    });

    for (const lineEl of lifelineSet) {
      lineEl.setAttribute("data-xmr-seq", "lifeline");
      snapshot.sequenceTaggedEls.push(lineEl);
    }

    // 2. Collect actor boxes (Pele .pele-actor / .pele-node or Legacy rect.actor)
    const actorEntries: Array<{ targetEl: Element; rectEl: SVGRectElement; xPos: number }> = [];
    const peleActors = Array.from(ctx.svgEl.querySelectorAll(".pele-actor, .pele-node"));
    if (peleActors.length > 0) {
      for (const el of peleActors) {
        const rect = el.querySelector<SVGRectElement>("rect:not(.xmr-sticky-strip)");
        if (!rect) continue;
        const r = rect.getBoundingClientRect();
        const xPos =
          r.width > 0
            ? r.left + r.width / 2
            : Number.parseFloat(rect.getAttribute("x") ?? "0") +
              Number.parseFloat(rect.getAttribute("width") ?? "0") / 2;
        actorEntries.push({ targetEl: el, rectEl: rect, xPos });
      }
    } else {
      ctx.svgEl
        .querySelectorAll<SVGRectElement>("rect.actor:not(.xmr-sticky-strip)")
        .forEach((rect) => {
          const r = rect.getBoundingClientRect();
          const xPos =
            r.width > 0
              ? r.left + r.width / 2
              : Number.parseFloat(rect.getAttribute("x") ?? "0") +
                Number.parseFloat(rect.getAttribute("width") ?? "0") / 2;
          actorEntries.push({ targetEl: rect, rectEl: rect, xPos });
        });
    }

    if (actorEntries.length > 0) {
      const colIndices = assignActorColumnIndices(actorEntries.map((a) => a.xPos));
      const maxCol = Math.max(...colIndices);

      if (presetId === "sticky-note") {
        actorEntries.forEach((entry, i) => {
          const colorIdx = colIndices[i] % 4;
          entry.targetEl.setAttribute("data-xmr-sticky", String(colorIdx));
          snapshot.stickyTaggedNodes.push(entry.targetEl);
          this.injectStickyStrip(entry.rectEl, snapshot);
        });
      } else if (presetId === "high-contrast") {
        actorEntries.forEach((entry, i) => {
          const col = colIndices[i];
          if (col === 0) {
            entry.targetEl.setAttribute("data-xmr-role", "entry");
            snapshot.roleTaggedNodes.push(entry.targetEl);
          } else if (maxCol > 0 && col === maxCol) {
            entry.targetEl.setAttribute("data-xmr-role", "terminal");
            snapshot.roleTaggedNodes.push(entry.targetEl);
          }
        });
      }
    }

    // 3. Collect sequence messages (Pele .pele-edge or Legacy messageLine0/1)
    const peleEdges = Array.from(ctx.svgEl.querySelectorAll(".pele-edge")).filter(
      (el) => !el.querySelector('[data-xmr-seq="lifeline"]') && !lifelineSet.has(el)
    );
    const legacyMessages = Array.from(
      ctx.svgEl.querySelectorAll(
        "line.messageLine0, line.messageLine1, path.messageLine0, path.messageLine1"
      )
    );
    const messageEls = peleEdges.length > 0 ? peleEdges : legacyMessages;

    if (presetId === "whiteboard-flow" && messageEls.length > 0) {
      messageEls.forEach((msgEl, idx) => {
        const colorIdx = idx % 4;
        msgEl.setAttribute("data-xmr-edge-color", String(colorIdx));
        snapshot.colorTaggedEdges.push(msgEl);
      });
      const msgLabels = Array.from(
        ctx.svgEl.querySelectorAll(".pele-edge-label, text.messageText")
      );
      msgLabels.forEach((lblEl, idx) => {
        lblEl.setAttribute("data-xmr-edge-color", String(idx % 4));
        snapshot.colorTaggedEdges.push(lblEl);
      });
    } else if (presetId === "signal-dark" && messageEls.length > 0) {
      messageEls.forEach((msgEl) => {
        const isLegacyAsync = msgEl.classList.contains("messageLine1");
        const primaryLine =
          msgEl.tagName.toLowerCase() === "line" || msgEl.tagName.toLowerCase() === "path"
            ? msgEl
            : msgEl.querySelector("path:not(.pele-marker), line:not(.pele-marker)");
        const hasDash = Boolean(primaryLine?.getAttribute("stroke-dasharray"));
        if (!isLegacyAsync && !hasDash) {
          msgEl.setAttribute("data-xmr-edge-role", "signal");
          snapshot.colorTaggedEdges.push(msgEl);
        }
      });
    }
  }

  private applyPresetDecorations(
    ctx: DiagramContext,
    presetId: string,
    snapshot: GeometrySnapshot
  ): void {
    const strategy = getThemeDecorationStrategy(ctx.diagramType);
    const nodeEls = Array.from(ctx.svgEl.querySelectorAll(".pele-node, .node"));
    const edgeEls = Array.from(ctx.svgEl.querySelectorAll(".pele-edge, .edgePath"));
    const edgeLabelEls = Array.from(ctx.svgEl.querySelectorAll(".pele-edge-label, .edgeLabel"));

    if (presetId === "whiteboard-flow") {
      if (!strategy.allowWhiteboardEdgeCycle) return;
      const edgeBoxes: Array<{ box: Box2D; colorIdx: number; groupEl: Element }> = [];
      edgeEls.forEach((edgeEl, idx) => {
        const colorIdx = idx % 4;
        edgeEl.setAttribute("data-xmr-edge-color", String(colorIdx));
        snapshot.colorTaggedEdges.push(edgeEl);

        const rect = edgeEl.getBoundingClientRect();
        if (rect.width > 0 || rect.height > 0) {
          edgeBoxes.push({
            colorIdx,
            groupEl: edgeEl,
            box: {
              id: String(idx),
              kind: "node",
              left: rect.left,
              top: rect.top,
              right: rect.right,
              bottom: rect.bottom
            }
          });
        }
      });

      edgeLabelEls.forEach((labelEl, idx) => {
        let colorIdx = idx % 4;
        const parentEdge = labelEl.closest(".pele-edge, .edgePath");
        const parentIdxAttr = parentEdge?.getAttribute("data-xmr-edge-color");
        if (parentIdxAttr !== null && parentIdxAttr !== undefined) {
          colorIdx = Number.parseInt(parentIdxAttr, 10) || 0;
        } else if (edgeBoxes.length > 0) {
          const r = labelEl.getBoundingClientRect();
          if (r.width > 0 || r.height > 0) {
            const cx = r.left + r.width / 2;
            const cy = r.top + r.height / 2;
            let bestDist = Infinity;
            for (const eb of edgeBoxes) {
              const dist = distancePointToBox(cx, cy, eb.box);
              if (dist < bestDist) {
                bestDist = dist;
                colorIdx = eb.colorIdx;
              }
            }
          }
        }
        labelEl.setAttribute("data-xmr-edge-color", String(colorIdx));
        snapshot.colorTaggedEdges.push(labelEl);
      });

      for (const item of snapshot.edgeLabelRadii) {
        item.el.setAttribute("rx", "11");
        item.el.setAttribute("ry", "11");
      }
      return;
    }

    if (presetId === "sticky-note") {
      if (!strategy.allowStickyStrips) return;
      const clusterColorMap = new Map<string, number>();
      const nodeClusterMap = new Map<string, string>();

      if (ctx.diagramType === "flowchart" && ctx.source.trim().length > 0) {
        const graph = parseFlowchartGraph(ctx.source);
        let clusterSeq = 0;
        for (const c of graph.clusters.values()) {
          clusterColorMap.set(c.id, clusterSeq % 4);
          clusterSeq += 1;
        }
        for (const n of graph.nodes.values()) {
          if (n.clusterId) {
            nodeClusterMap.set(n.id, n.clusterId);
          }
        }
      }

      let unclusteredIdx = 0;
      nodeEls.forEach((nodeEl) => {
        if (
          ctx.diagramType === "state" &&
          (nodeEl.classList.contains("start") ||
            nodeEl.classList.contains("end") ||
            nodeEl.classList.contains("statediagram-cluster"))
        ) {
          return;
        }
        const nodeId = ctx.diagramType === "flowchart" ? this.resolveDomNodeId(ctx, nodeEl) : null;
        const clusterId = nodeId ? nodeClusterMap.get(nodeId) : undefined;
        const colorIdx =
          clusterId !== undefined && clusterColorMap.has(clusterId)
            ? clusterColorMap.get(clusterId)!
            : unclusteredIdx++ % 4;

        nodeEl.setAttribute("data-xmr-sticky", String(colorIdx));
        snapshot.stickyTaggedNodes.push(nodeEl);

        const rect = nodeEl.querySelector<SVGRectElement>("rect:not(.xmr-sticky-strip)");
        if (!rect) return;
        this.injectStickyStrip(rect, snapshot);
      });
      return;
    }

    if (presetId === "high-contrast" && ctx.diagramType === "flowchart" && ctx.source.trim().length > 0) {
      const graph = parseFlowchartGraph(ctx.source);
      if (graph.edges.length === 0) return;

      const inDegree = new Map<string, number>();
      const outDegree = new Map<string, number>();
      for (const edge of graph.edges) {
        outDegree.set(edge.from, (outDegree.get(edge.from) ?? 0) + 1);
        inDegree.set(edge.to, (inDegree.get(edge.to) ?? 0) + 1);
      }

      const decisionSet = new Set(snapshot.decisionNodes);
      for (const nodeEl of nodeEls) {
        if (decisionSet.has(nodeEl)) continue;
        const nodeId = this.resolveDomNodeId(ctx, nodeEl);
        if (!nodeId) continue;
        const inD = inDegree.get(nodeId) ?? 0;
        const outD = outDegree.get(nodeId) ?? 0;
        if (inD === 0 && outD > 0) {
          nodeEl.setAttribute("data-xmr-role", "entry");
          snapshot.roleTaggedNodes.push(nodeEl);
        } else if (outD === 0 && inD > 0) {
          nodeEl.setAttribute("data-xmr-role", "terminal");
          snapshot.roleTaggedNodes.push(nodeEl);
        }
      }
      return;
    }

    if (presetId === "signal-dark" && edgeEls.length > 0) {
      let taggedAny = false;
      if (ctx.diagramType === "flowchart" && ctx.source.trim().length > 0) {
        const graph = parseFlowchartGraph(ctx.source);
        const outDegree = new Map<string, number>();
        for (const edge of graph.edges) {
          outDegree.set(edge.from, (outDegree.get(edge.from) ?? 0) + 1);
        }

        const highlightTargets = new Set<string>();
        for (const id of graph.nodes.keys()) {
          if ((outDegree.get(id) ?? 0) === 0) {
            highlightTargets.add(id);
          }
        }
        for (const cluster of graph.clusters.values()) {
          if ((outDegree.get(cluster.id) ?? 0) === 0) {
            highlightTargets.add(cluster.id);
          }
        }
        for (const nodeEl of snapshot.decisionNodes) {
          const nid = this.resolveDomNodeId(ctx, nodeEl);
          if (nid) highlightTargets.add(nid);
        }

        const boxes: Box2D[] = [];
        for (const nodeEl of nodeEls) {
          const nid = this.resolveDomNodeId(ctx, nodeEl);
          if (!nid) continue;
          const r = nodeEl.getBoundingClientRect();
          if (r.width > 0 && r.height > 0) {
            boxes.push({
              id: nid,
              kind: "node",
              left: r.left,
              top: r.top,
              right: r.right,
              bottom: r.bottom
            });
          }
        }

        if (boxes.length > 0 && highlightTargets.size > 0) {
          for (const edgeEl of edgeEls) {
            const pathEl = Array.from(edgeEl.querySelectorAll("path")).find((p) => !isMarkerPath(p));
            if (!pathEl) continue;
            const pts = getPathEndpoints(pathEl);
            if (!pts) continue;
            const endBox = findNearestBox(pts.endX, pts.endY, boxes, 48);
            const startBox = findNearestBox(pts.startX, pts.startY, boxes, 48);
            if (
              (endBox && highlightTargets.has(endBox.id)) ||
              (startBox && snapshot.decisionNodes.some((d) => this.resolveDomNodeId(ctx, d) === startBox.id))
            ) {
              edgeEl.setAttribute("data-xmr-edge-role", "signal");
              snapshot.colorTaggedEdges.push(edgeEl);
              taggedAny = true;
            }
          }
        }
      }

      if (!taggedAny && strategy.allowSignalFallbackEdge) {
        const fallbackEdge = edgeEls[edgeEls.length - 1];
        fallbackEdge.setAttribute("data-xmr-edge-role", "signal");
        snapshot.colorTaggedEdges.push(fallbackEdge);
      }
    }
  }

  private applyClusterLabelLayout(ctx: DiagramContext, snapshot: GeometrySnapshot): void {
    const clusterEls = Array.from(ctx.svgEl.querySelectorAll(".pele-cluster, .cluster"));
    if (clusterEls.length === 0) return;

    const nodeRects: DOMRect[] = [];
    ctx.svgEl.querySelectorAll(".pele-node, .node").forEach((nodeEl) => {
      const r = nodeEl.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        nodeRects.push(r);
      }
    });

    const clusterClientRects = new Map<Element, DOMRect>();
    for (const cEl of clusterEls) {
      const ownRectEl =
        Array.from(cEl.children).find((ch): ch is SVGRectElement => ch.tagName.toLowerCase() === "rect") ??
        cEl.querySelector<SVGRectElement>("rect");
      if (ownRectEl) {
        const r = ownRectEl.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          clusterClientRects.set(cEl, r);
        }
      }
    }

    for (const clusterEl of clusterEls) {
      const rectEl =
        Array.from(clusterEl.children).find(
          (ch): ch is SVGRectElement => ch.tagName.toLowerCase() === "rect"
        ) ?? clusterEl.querySelector<SVGRectElement>("rect");
      if (!rectEl) continue;

      const rw =
        Number.parseFloat(rectEl.getAttribute("width") ?? "0") || rectEl.width?.baseVal?.value || 0;
      const rh =
        Number.parseFloat(rectEl.getAttribute("height") ?? "0") || rectEl.height?.baseVal?.value || 0;
      if (rw <= 0 || rh <= 0) continue;

      const rx = rectEl.hasAttribute("x")
        ? Number.parseFloat(rectEl.getAttribute("x") ?? "0")
        : (rectEl.x?.baseVal?.value ?? 0);
      const ry = rectEl.hasAttribute("y")
        ? Number.parseFloat(rectEl.getAttribute("y") ?? "0")
        : (rectEl.y?.baseVal?.value ?? 0);

      let topHeadroom = Math.min(34, rh * 0.35);
      const clusterClient = clusterClientRects.get(clusterEl);
      if (clusterClient && clusterClient.width > 0 && clusterClient.height > 0) {
        const scaleY = clusterClient.height / rh;
        const clusterArea = clusterClient.width * clusterClient.height;
        let minTopGap = Infinity;

        for (const nr of nodeRects) {
          const ncx = nr.left + nr.width / 2;
          const ncy = nr.top + nr.height / 2;
          if (
            ncx >= clusterClient.left &&
            ncx <= clusterClient.right &&
            ncy >= clusterClient.top &&
            ncy <= clusterClient.bottom
          ) {
            const topGap = (nr.top - clusterClient.top) / scaleY;
            if (topGap >= 8 && topGap < minTopGap) {
              minTopGap = topGap;
            }
          }
        }

        for (const [otherEl, or] of clusterClientRects) {
          if (otherEl === clusterEl) continue;
          if (or.width * or.height >= clusterArea * 0.95) continue;
          const ocx = or.left + or.width / 2;
          const ocy = or.top + or.height / 2;
          if (
            ocx >= clusterClient.left &&
            ocx <= clusterClient.right &&
            ocy >= clusterClient.top &&
            ocy <= clusterClient.bottom
          ) {
            const topGap = (or.top - clusterClient.top) / scaleY;
            if (topGap >= 8 && topGap < minTopGap) {
              minTopGap = topGap;
            }
          }
        }

        topHeadroom = Number.isFinite(minTopGap) ? minTopGap : Math.min(36, rh);
      }

      const directLabel = Array.from(clusterEl.children).find((ch) =>
        ch.matches(".pele-cluster-label, .cluster-label, text")
      );
      const labelEl =
        directLabel ?? clusterEl.querySelector(".pele-cluster-label, .cluster-label");
      if (!labelEl) continue;

      const foEl = labelEl.querySelector<SVGForeignObjectElement>("foreignObject");
      if (foEl) {
        const innerEl = foEl.querySelector<HTMLElement>("div, span");
        const fullText = (innerEl?.textContent ?? labelEl.textContent ?? "")
          .replace(/\s+/g, " ")
          .trim();
        if (!fullText) continue;

        const wrapperEl = labelEl !== foEl ? labelEl : null;
        snapshot.clusterLabels.push({
          clusterEl,
          kind: "foreign-object",
          wrapperEl,
          origWrapperTransform: wrapperEl?.getAttribute("transform") ?? null,
          foEl,
          origFoX: foEl.getAttribute("x"),
          origFoY: foEl.getAttribute("y"),
          origFoWidth: foEl.getAttribute("width"),
          origFoHeight: foEl.getAttribute("height"),
          foInnerEl: innerEl,
          origInnerStyle: innerEl?.getAttribute("style") ?? null,
          origInnerTitle: innerEl?.getAttribute("title") ?? null
        });

        clusterEl.setAttribute("data-xmr-full-title", fullText);
        if (wrapperEl) {
          wrapperEl.setAttribute("data-xmr-full-title", fullText);
          wrapperEl.setAttribute(
            "transform",
            `translate(${rx + (rw < 160 ? 8 : 12)}, ${ry + 4})`
          );
        }

        const padX = rw < 160 ? 8 : 12;
        const availWidth = Math.max(40, rw - padX * 2);
        const maxLines = topHeadroom >= 34 ? 2 : 1;
        foEl.setAttribute("x", "0");
        foEl.setAttribute("y", "0");
        foEl.setAttribute("width", String(availWidth));
        foEl.setAttribute("height", String(maxLines === 2 ? 34 : 22));
        if (innerEl) {
          innerEl.classList.add("xmr-cluster-fo-fit");
          innerEl.setAttribute("data-xmr-lines", String(maxLines));
          innerEl.setAttribute("title", fullText);
        }
        continue;
      }

      const textEl: SVGTextElement | null =
        labelEl.tagName.toLowerCase() === "text"
          ? (labelEl as SVGTextElement)
          : labelEl.querySelector<SVGTextElement>("text");
      if (!textEl) continue;

      const wrapperEl = labelEl !== textEl ? labelEl : null;
      const tspans = Array.from(textEl.querySelectorAll("tspan"));
      const rawText =
        tspans.length > 1
          ? tspans
              .map((t) => (t.textContent ?? "").trim())
              .filter(Boolean)
              .join("\n")
          : (textEl.textContent ?? "").trim();
      if (!rawText) continue;

      const normalizedFullTitle = rawText.replace(/\s+/g, " ").trim();

      snapshot.clusterLabels.push({
        clusterEl,
        kind: "svg-text",
        wrapperEl,
        origWrapperTransform: wrapperEl?.getAttribute("transform") ?? null,
        textEl,
        origX: textEl.getAttribute("x"),
        origY: textEl.getAttribute("y"),
        origAnchor: textEl.getAttribute("text-anchor"),
        origBaseline: textEl.getAttribute("dominant-baseline"),
        origStyle: textEl.getAttribute("style"),
        origChildNodes: Array.from(textEl.childNodes).map((n) => n.cloneNode(true))
      });

      const computedFs = Number.parseFloat(window.getComputedStyle(textEl).fontSize || "");
      const baseFontSize = Number.isFinite(computedFs) && computedFs > 0 ? computedFs : 13;

      const measureWidth = (candidate: string, fontSize: number, tighten: boolean): number => {
        textEl.classList.add("xmr-cluster-title-sized");
        textEl.setCssProps({ "--xmr-cluster-font-size": `${fontSize}px` });
        textEl.classList.toggle("xmr-cluster-title-tight", tighten);
        textEl.textContent = candidate;
        let len = 0;
        if (typeof textEl.getComputedTextLength === "function") {
          try {
            len = textEl.getComputedTextLength();
          } catch {
            len = 0;
          }
        }
        return Number.isFinite(len) && len > 0 ? len : estimateTextWidthFallback(candidate, fontSize);
      };

      const plan = computeClusterLabelPlan({
        text: rawText,
        rect: { x: rx, y: ry, width: rw, height: rh },
        topHeadroom,
        baseFontSize,
        measureWidth
      });

      clusterEl.setAttribute("data-xmr-full-title", normalizedFullTitle);
      if (wrapperEl) {
        wrapperEl.setAttribute("data-xmr-full-title", normalizedFullTitle);
        wrapperEl.setAttribute("transform", `translate(${plan.x}, ${plan.y})`);
        textEl.setAttribute("x", "0");
        textEl.setAttribute("y", "0");
      } else {
        textEl.setAttribute("x", String(plan.x));
        textEl.setAttribute("y", String(plan.y));
      }
      const tspanX = wrapperEl ? "0" : String(plan.x);

      textEl.setAttribute("text-anchor", plan.anchor);
      textEl.setAttribute("dominant-baseline", "central");
      const needsResize = Math.abs(plan.fontSize - baseFontSize) > 0.05;
      textEl.classList.toggle("xmr-cluster-title-sized", needsResize);
      textEl.setCssProps({
        "--xmr-cluster-font-size": needsResize ? `${plan.fontSize}px` : ""
      });

      textEl.classList.add("xmr-cluster-title");
      textEl.classList.toggle("xmr-cluster-title-tight", plan.tightenTracking);
      textEl.classList.toggle("xmr-cluster-title-truncated", plan.truncated);

      textEl.replaceChildren();
      if (plan.lines.length <= 1) {
        textEl.appendChild(document.createTextNode(plan.lines[0] ?? normalizedFullTitle));
      } else {
        plan.lines.forEach((line, idx) => {
          const tspan = document.createElementNS(SVG_NS, "tspan");
          tspan.setAttribute("x", tspanX);
          tspan.setAttribute("dy", idx === 0 ? "0" : String(plan.lineHeight));
          tspan.textContent = line;
          textEl.appendChild(tspan);
        });
      }

      if (plan.truncated) {
        const titleEl = document.createElementNS(SVG_NS, "title");
        titleEl.classList.add("xmr-cluster-tooltip");
        titleEl.textContent = normalizedFullTitle;
        textEl.appendChild(titleEl);
      }
    }
  }
}
