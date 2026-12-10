import assert from "node:assert/strict";
import test from "node:test";
import {
  extractFlowchartNodeId,
  findEdgeLabel,
  findFlowchartNodeByLabelText,
  findSubgraphTitle,
  FlowchartDialect,
  replaceEdgeLabel,
  replaceSubgraphTitle
} from "../src/plugins/inline-edit/dialects/flowchart.ts";

const dialect = new FlowchartDialect();

test("extractFlowchartNodeId parses Mermaid flowchart DOM IDs", () => {
  assert.equal(extractFlowchartNodeId("flowchart-L4A-12"), "L4A");
  assert.equal(extractFlowchartNodeId("flowchart-node_1-0"), "node_1");
  assert.equal(extractFlowchartNodeId(""), null);
});

test("FlowchartDialect replaces Chinese LR flowchart node labels across shapes", () => {
  const source = [
    "flowchart LR",
    "    A[业务人员提问] --> B(理解目标与澄清意图)",
    '    B --> C{"需要确认歧义?"}',
    '    C -->|是| D(["返回澄清选项"])',
    "    C -->|否| E((执行查询))",
    "    E --> F[[生成分析报告]]"
  ].join("\n");

  const r1 = dialect.replaceNodeLabel(source, "A", "分析师发起提问");
  assert.equal(r1.ok, true);
  if (r1.ok) {
    assert.match(r1.nextSource, /A\[分析师发起提问\]/);
    assert.match(r1.nextSource, /B\(理解目标与澄清意图\)/);
  }

  const r2 = dialect.replaceNodeLabel(source, "C", "是否需要补充口径: 是/否");
  assert.equal(r2.ok, true);
  if (r2.ok) {
    assert.match(r2.nextSource, /C\{"是否需要补充口径: 是\/否"\}/);
  }

  const r3 = dialect.replaceNodeLabel(source, "F", "生成报告\n并归档");
  assert.equal(r3.ok, true);
  if (r3.ok) {
    assert.match(r3.nextSource, /F\[\["生成报告<br\/>并归档"\]\]/);
  }
});

test("FlowchartDialect handles multi-layer subgraphs and ignores comments/style directives", () => {
  const source = [
    "flowchart TB",
    "    %% A[comment should be ignored]",
    '    subgraph L4["L4 上下文层"]',
    '        L4A["JIT 渐进式披露<br/>（Anthropic #1）"]',
    "    end",
    "    classDef focus fill:#EEEDFE",
    "    class L4A focus",
    "    style L4A stroke:#534AB7"
  ].join("\n");

  const lookup = dialect.findNodeLabel(source, "L4A");
  assert.equal(lookup.status, "found");
  assert.equal(lookup.currentText, "JIT 渐进式披露\n（Anthropic #1）");

  const replaced = dialect.replaceNodeLabel(source, "L4A", "JIT 按需加载\n上下文裁剪");
  assert.equal(replaced.ok, true);
  if (replaced.ok) {
    assert.match(replaced.nextSource, /L4A\["JIT 按需加载<br\/>上下文裁剪"\]/);
    assert.match(replaced.nextSource, /%% A\[comment should be ignored\]/);
    assert.match(replaced.nextSource, /style L4A stroke:#534AB7/);
  }
});

test("FlowchartDialect refuses ambiguous duplicate definitions or missing node IDs", () => {
  const duplicated = [
    "flowchart LR",
    "    A[First] --> B[Second]",
    "    A[Duplicate] --> C[Third]"
  ].join("\n");

  const lookup = dialect.findNodeLabel(duplicated, "A");
  assert.equal(lookup.status, "ambiguous");

  const res = dialect.replaceNodeLabel(duplicated, "A", "Changed");
  assert.equal(res.ok, false);

  const missing = dialect.replaceNodeLabel(duplicated, "ZZZ", "Nope");
  assert.equal(missing.ok, false);
});

test("findFlowchartNodeByLabelText matches unambiguously and rejects duplicates", () => {
  const source = [
    "flowchart LR",
    '    L4C["跨窗口交接清单与进度日志<br/>(Anthropic #3)"] --> L3A[状态机]',
    '    Dup1[重复标签] --> Dup2[重复标签]'
  ].join("\n");

  const found = findFlowchartNodeByLabelText(source, "跨窗口交接清单与进度日志 (Anthropic #3)");
  assert.equal(found.status, "found");
  assert.equal(found.nodeId, "L4C");

  const dup = findFlowchartNodeByLabelText(source, "重复标签");
  assert.equal(dup.status, "ambiguous");

  const none = findFlowchartNodeByLabelText(source, "不存在的节点");
  assert.equal(none.status, "not-found");
});

test("findSubgraphTitle & replaceSubgraphTitle update bracketed, quoted, and bare subgraphs", () => {
  const source = [
    "flowchart TB",
    '    subgraph L4["L4 上下文层"]',
    "        A[Node] --> B[Next]",
    "    end",
    "    subgraph BareGroup",
    "        C[Other]",
    "    end"
  ].join("\n");

  const l1 = findSubgraphTitle(source, "L4", "L4 上下文层");
  assert.equal(l1.status, "found");
  assert.equal(l1.currentText, "L4 上下文层");

  const r1 = replaceSubgraphTitle(source, "L4", "L4 上下文层", "L4 编排层\n核心");
  assert.equal(r1.ok, true);
  if (r1.ok) {
    assert.match(r1.nextSource, /subgraph L4\["L4 编排层<br\/>核心"\]/);
  }

  const r2 = replaceSubgraphTitle(source, null, "BareGroup", "新分组");
  assert.equal(r2.ok, true);
  if (r2.ok) {
    assert.match(r2.nextSource, /subgraph 新分组/);
  }
});

test("findEdgeLabel & replaceEdgeLabel update pipe/inline labels and disambiguate via endpoints", () => {
  const source = [
    "flowchart LR",
    "    A[Start] -->|成功| B[Done]",
    "    A -.->|重试| C[Retry]",
    "    D[Alt] -->|成功| E[AltDone]",
    "    C -- 退避后 --> A"
  ].join("\n");

  const unique = findEdgeLabel(source, "重试");
  assert.equal(unique.status, "found");
  const rUnique = replaceEdgeLabel(source, "重试", "指数退避\n重试");
  assert.equal(rUnique.ok, true);
  if (rUnique.ok) {
    assert.match(rUnique.nextSource, /A -\.\->\|"指数退避<br\/>重试"\| C\[Retry\]/);
  }

  const inlineRes = replaceEdgeLabel(source, "退避后", "立即恢复");
  assert.equal(inlineRes.ok, true);
  if (inlineRes.ok) {
    assert.match(inlineRes.nextSource, /C -- 立即恢复 --> A/);
  }

  // Ambiguous "成功" without endpoints refuses; with endpoints disambiguates cleanly
  const amb = findEdgeLabel(source, "成功");
  assert.equal(amb.status, "ambiguous");

  const disamb = replaceEdgeLabel(source, "成功", "通过校验", { from: "A", to: "B" });
  assert.equal(disamb.ok, true);
  if (disamb.ok) {
    assert.match(disamb.nextSource, /A\[Start\] -->\|通过校验\| B\[Done\]/);
    assert.match(disamb.nextSource, /D\[Alt\] -->\|成功\| E\[AltDone\]/);
  }
});
