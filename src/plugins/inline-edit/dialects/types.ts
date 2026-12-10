import type { DiagramType } from "../../../core/types.ts";

export interface NodeLabelLookup {
  status: "found" | "not-found" | "ambiguous";
  nodeId: string;
  currentText?: string;
  wasQuoted?: boolean;
  reason?: string;
}

export type NodeLabelReplaceResult =
  | { ok: true; nextSource: string; previousText: string }
  | { ok: false; reason: string };

export interface InlineEditDialect {
  readonly diagramType: DiagramType;
  extractNodeId(nodeEl: Element): string | null;
  findNodeLabel(source: string, nodeId: string): NodeLabelLookup;
  replaceNodeLabel(source: string, nodeId: string, newText: string): NodeLabelReplaceResult;
}
