import assert from "node:assert/strict";
import test from "node:test";
import {
  findEnclosingMermaidFence,
  matchMermaidFenceBySignature,
  replaceFencedMermaidBody
} from "../src/core/fence-utils.ts";

test("findEnclosingMermaidFence locates the right block among multiple mermaid blocks", () => {
  const doc = [
    "# Title",
    "```mermaid",
    "flowchart LR",
    "  A[One] --> B[Two]",
    "```",
    "",
    "Some text",
    "",
    "~~~mermaid",
    "flowchart LR",
    "  X[Alpha] --> Y[Beta]",
    "~~~"
  ];

  const first = findEnclosingMermaidFence(doc, 2);
  assert.ok(first);
  assert.equal(first.lineStart, 1);
  assert.equal(first.lineEnd, 4);

  const second = findEnclosingMermaidFence(doc, 10);
  assert.ok(second);
  assert.equal(second.lineStart, 8);
  assert.equal(second.lineEnd, 11);
  assert.match(second.source, /X\[Alpha\]/);
});

test("replaceFencedMermaidBody preserves CRLF, indentation, and surrounding content", () => {
  const doc = [
    "# Note",
    "  ```mermaid",
    "  flowchart LR",
    "    A[Old] --> B[End]",
    "  ```",
    "Footer"
  ].join("\r\n");

  const next = replaceFencedMermaidBody(
    doc,
    1,
    4,
    "  flowchart LR\n    A[New] --> B[End]"
  );

  assert.ok(next);
  assert.ok(next.includes("\r\n"));
  assert.match(next, /# Note\r\n  ```mermaid\r\n  flowchart LR\r\n    A\[New\] --> B\[End\]\r\n  ```\r\nFooter/);
});

test("replaceFencedMermaidBody rejects invalid fence bounds", () => {
  const doc = ["# Not a fence", "hello", "world"].join("\n");
  assert.equal(replaceFencedMermaidBody(doc, 0, 2, "flowchart LR"), null);
});

test("matchMermaidFenceBySignature picks the exact block regardless of scroll virtualization", () => {
  const doc = [
    "# Long Note",
    "```mermaid",
    "flowchart LR",
    "  A[需求分析] --> B[设计方案]",
    "```",
    "",
    "```mermaid",
    "flowchart TB",
    "  L4A[JIT 渐进式披露] --> L4C[跨窗口交接清单与进度日志]",
    "```"
  ];

  const match = matchMermaidFenceBySignature(
    doc,
    ["L4A", "L4C"],
    ["JIT 渐进式披露", "跨窗口交接清单与进度日志"]
  );
  assert.ok(match);
  assert.equal(match.lineStart, 6);
  assert.match(match.source, /L4C\[跨窗口交接清单与进度日志\]/);
});
