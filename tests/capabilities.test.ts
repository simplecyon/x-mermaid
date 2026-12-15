import test from "node:test";
import assert from "node:assert/strict";
import { NativeMermaidAdapter } from "../src/adapters/native-mermaid.ts";
import { getDiagramCapabilities } from "../src/core/capabilities.ts";
import type { DiagramType } from "../src/core/types.ts";

test("NativeMermaidAdapter detects all 12 supported Mermaid diagram types from source", () => {
  const adapter = new NativeMermaidAdapter();
  const cases: Array<[string, DiagramType]> = [
    ["flowchart LR\n  A --> B", "flowchart"],
    ["graph TD\n  A --> B", "flowchart"],
    ["%%\n%% comment\n---\ntitle: Demo\n---\nsequenceDiagram\n  A->>B: Hi", "sequence"],
    ["stateDiagram-v2\n  [*] --> Idle", "state"],
    ["classDiagram\n  class A", "class"],
    ["erDiagram\n  A ||--o{ B : has", "er"],
    ["mindmap\n  root((X))", "mindmap"],
    ["gantt\n  title Plan", "gantt"],
    ["pie showData\n  \"A\" : 50", "pie"],
    ["gitGraph\n  commit", "gitGraph"],
    ["journey\n  title Trip", "journey"],
    ["timeline\n  v1 : Init", "timeline"],
    ["quadrantChart\n  title Matrix", "quadrant"],
    ["C4Context\n  Person(a, \"A\")", "unknown"]
  ];

  for (const [src, expected] of cases) {
    assert.equal(adapter.detectDiagramType(src), expected, `Failed for source: ${src}`);
  }
});

test("getDiagramCapabilities exposes flow/focus/edit flags matching each diagram paradigm", () => {
  assert.deepEqual(getDiagramCapabilities("flowchart"), {
    supportsFlowMotion: true,
    focusMode: "topology",
    supportsFocusCenter: true,
    supportsInlineEdit: true
  });

  assert.deepEqual(getDiagramCapabilities("sequence"), {
    supportsFlowMotion: true,
    focusMode: "none",
    supportsFocusCenter: false,
    supportsInlineEdit: false
  });

  assert.deepEqual(getDiagramCapabilities("state"), {
    supportsFlowMotion: true,
    focusMode: "none",
    supportsFocusCenter: false,
    supportsInlineEdit: false
  });

  const staticTypes: DiagramType[] = [
    "class",
    "er",
    "mindmap",
    "gantt",
    "pie",
    "gitGraph",
    "journey",
    "timeline",
    "quadrant"
  ];
  for (const dt of staticTypes) {
    assert.deepEqual(
      getDiagramCapabilities(dt),
      {
        supportsFlowMotion: false,
        focusMode: "none",
        supportsFocusCenter: false,
        supportsInlineEdit: false
      },
      `Expected static read-only capabilities for ${dt}`
    );
  }
});

test("SVG-only detection distinguishes ER from unrelated roles containing er", () => {
  const adapter = new NativeMermaidAdapter();
  for (const [role, expected] of [
    ["er", "er"], ["erDiagram", "er"], ["entity-relationship", "er"],
    ["user journey", "journey"], ["unknown renderer", "unknown"]
  ]) {
    const svg = { classList: { contains: () => false }, getAttribute: () => role };
    assert.equal(adapter.detectDiagramType("", svg as unknown as SVGSVGElement), expected);
  }
});
