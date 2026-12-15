import type { DiagramType } from "../../core/types.ts";

export interface DiagramThemeStrategy {
  readonly applyNodeRectRadius: boolean;
  readonly allowStickyStrips: boolean;
  readonly allowWhiteboardEdgeCycle: boolean;
  readonly allowSignalFallbackEdge: boolean;
}

const STRATEGY_TABLE: Record<DiagramType, DiagramThemeStrategy> = {
  flowchart: {
    applyNodeRectRadius: true,
    allowStickyStrips: true,
    allowWhiteboardEdgeCycle: true,
    allowSignalFallbackEdge: true
  },
  sequence: {
    applyNodeRectRadius: true,
    allowStickyStrips: true,
    allowWhiteboardEdgeCycle: true,
    allowSignalFallbackEdge: true
  },
  state: {
    applyNodeRectRadius: true,
    allowStickyStrips: true,
    allowWhiteboardEdgeCycle: true,
    allowSignalFallbackEdge: true
  },
  class: {
    applyNodeRectRadius: true,
    allowStickyStrips: false,
    allowWhiteboardEdgeCycle: false,
    allowSignalFallbackEdge: false
  },
  er: {
    applyNodeRectRadius: false,
    allowStickyStrips: false,
    allowWhiteboardEdgeCycle: false,
    allowSignalFallbackEdge: false
  },
  mindmap: {
    applyNodeRectRadius: false,
    allowStickyStrips: false,
    allowWhiteboardEdgeCycle: true,
    allowSignalFallbackEdge: false
  },
  gantt: {
    applyNodeRectRadius: false,
    allowStickyStrips: false,
    allowWhiteboardEdgeCycle: false,
    allowSignalFallbackEdge: false
  },
  pie: {
    applyNodeRectRadius: false,
    allowStickyStrips: false,
    allowWhiteboardEdgeCycle: false,
    allowSignalFallbackEdge: false
  },
  gitGraph: {
    applyNodeRectRadius: false,
    allowStickyStrips: false,
    allowWhiteboardEdgeCycle: false,
    allowSignalFallbackEdge: false
  },
  journey: {
    applyNodeRectRadius: false,
    allowStickyStrips: false,
    allowWhiteboardEdgeCycle: false,
    allowSignalFallbackEdge: false
  },
  timeline: {
    applyNodeRectRadius: false,
    allowStickyStrips: false,
    allowWhiteboardEdgeCycle: false,
    allowSignalFallbackEdge: false
  },
  quadrant: {
    applyNodeRectRadius: false,
    allowStickyStrips: false,
    allowWhiteboardEdgeCycle: false,
    allowSignalFallbackEdge: false
  },
  unknown: {
    applyNodeRectRadius: true,
    allowStickyStrips: false,
    allowWhiteboardEdgeCycle: true,
    allowSignalFallbackEdge: false
  }
};

export function getThemeDecorationStrategy(diagramType: DiagramType): DiagramThemeStrategy {
  return STRATEGY_TABLE[diagramType] ?? STRATEGY_TABLE.unknown;
}
