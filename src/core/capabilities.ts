import type { DiagramType } from "./types.ts";

export type FocusCapability = "topology" | "none";

export interface DiagramCapabilities {
  readonly supportsFlowMotion: boolean;
  readonly focusMode: FocusCapability;
  readonly supportsFocusCenter: boolean;
  readonly supportsInlineEdit: boolean;
}

const CAPABILITY_TABLE: Record<DiagramType, DiagramCapabilities> = {
  flowchart: {
    supportsFlowMotion: true,
    focusMode: "topology",
    supportsFocusCenter: true,
    supportsInlineEdit: true
  },
  sequence: {
    supportsFlowMotion: true,
    focusMode: "none",
    supportsFocusCenter: false,
    supportsInlineEdit: false
  },
  state: {
    supportsFlowMotion: true,
    focusMode: "none",
    supportsFocusCenter: false,
    supportsInlineEdit: false
  },
  class: {
    supportsFlowMotion: false,
    focusMode: "none",
    supportsFocusCenter: false,
    supportsInlineEdit: false
  },
  er: {
    supportsFlowMotion: false,
    focusMode: "none",
    supportsFocusCenter: false,
    supportsInlineEdit: false
  },
  mindmap: {
    supportsFlowMotion: false,
    focusMode: "none",
    supportsFocusCenter: false,
    supportsInlineEdit: false
  },
  gantt: {
    supportsFlowMotion: false,
    focusMode: "none",
    supportsFocusCenter: false,
    supportsInlineEdit: false
  },
  pie: {
    supportsFlowMotion: false,
    focusMode: "none",
    supportsFocusCenter: false,
    supportsInlineEdit: false
  },
  gitGraph: {
    supportsFlowMotion: false,
    focusMode: "none",
    supportsFocusCenter: false,
    supportsInlineEdit: false
  },
  journey: {
    supportsFlowMotion: false,
    focusMode: "none",
    supportsFocusCenter: false,
    supportsInlineEdit: false
  },
  timeline: {
    supportsFlowMotion: false,
    focusMode: "none",
    supportsFocusCenter: false,
    supportsInlineEdit: false
  },
  quadrant: {
    supportsFlowMotion: false,
    focusMode: "none",
    supportsFocusCenter: false,
    supportsInlineEdit: false
  },
  unknown: {
    supportsFlowMotion: true,
    focusMode: "none",
    supportsFocusCenter: false,
    supportsInlineEdit: false
  }
};

export function getDiagramCapabilities(diagramType: DiagramType): DiagramCapabilities {
  return CAPABILITY_TABLE[diagramType] ?? CAPABILITY_TABLE.unknown;
}
