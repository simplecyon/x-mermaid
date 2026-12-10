import assert from "node:assert/strict";
import test from "node:test";
import {
  computeClusterLabelPlan,
  estimateTextWidthFallback,
  truncateLineWithEllipsis
} from "../src/plugins/theme/cluster-layout.ts";

const measure = (text: string, fontSize: number, tightenTracking: boolean): number => {
  const base = estimateTextWidthFallback(text, fontSize);
  return tightenTracking ? base * 0.96 : base;
};

test("ClusterLayout Stage 1 places short title top-left without shrinking or truncation", () => {
  const plan = computeClusterLabelPlan({
    text: "核心引擎模块",
    rect: { x: 100, y: 40, width: 280, height: 180 },
    topHeadroom: 32,
    baseFontSize: 13,
    measureWidth: measure
  });

  assert.deepEqual(plan.lines, ["核心引擎模块"]);
  assert.equal(plan.x, 112);
  assert.equal(plan.y, 56);
  assert.equal(plan.anchor, "start");
  assert.equal(plan.fontSize, 13);
  assert.equal(plan.tightenTracking, false);
  assert.equal(plan.truncated, false);
});

test("ClusterLayout Stage 2 shrinks font slightly and tightens tracking to keep 1 line", () => {
  // availWidth for width=190 (padX=12) is 166px.
  // 14 CJK chars = 182px at 13px (even 0.96 tracking is 174.7px > 166),
  // while at minFontSize=10.7 it is 143.8px <= 166, so fontSize shrinks cleanly into [10.7, 13).
  const text = "分布式状态同步与异步调度模块";
  const w13 = measure(text, 13, false);
  assert.ok(w13 > 170);

  const plan = computeClusterLabelPlan({
    text,
    rect: { x: 20, y: 10, width: 190, height: 150 },
    topHeadroom: 30,
    baseFontSize: 13,
    measureWidth: measure
  });

  assert.equal(plan.lines.length, 1);
  assert.equal(plan.lines[0], text);
  assert.ok(plan.fontSize < 13 && plan.fontSize >= 10.7);
  assert.equal(plan.tightenTracking, true);
  assert.equal(plan.truncated, false);
  assert.ok(measure(plan.lines[0], plan.fontSize, plan.tightenTracking) <= 190 - 24);
});

test("ClusterLayout Stage 3 wraps very long Chinese/mixed title into 2 lines when headroom allows", () => {
  const text = "L2 记忆持久化与跨窗口交接层：Anthropic Checkpoint 机制";
  const plan = computeClusterLabelPlan({
    text,
    rect: { x: 50, y: 20, width: 240, height: 220 },
    topHeadroom: 42,
    baseFontSize: 13,
    measureWidth: measure
  });

  assert.equal(plan.lines.length, 2);
  assert.equal(plan.tightenTracking, true);
  assert.ok(plan.y < 20 + 42 - plan.lineHeight);
  for (const line of plan.lines) {
    assert.ok(measure(line, plan.fontSize, true) <= 240 - 24);
  }
});

test("ClusterLayout Stage 3 truncates cleanly to 1 line with ellipsis when vertical headroom is tight", () => {
  const text = "跨会话状态同步：长链路持久化存储与异步索引更新流水线";
  const plan = computeClusterLabelPlan({
    text,
    rect: { x: 0, y: 0, width: 200, height: 140 },
    topHeadroom: 24,
    baseFontSize: 13,
    measureWidth: measure
  });

  assert.equal(plan.lines.length, 1);
  assert.equal(plan.truncated, true);
  assert.ok(plan.lines[0].endsWith("…"));
  assert.ok(!/[：:，,、—\-·\/（(]…$/.test(plan.lines[0]));
  assert.ok(measure(plan.lines[0], plan.fontSize, true) <= 200 - 24);

  const stripped = truncateLineWithEllipsis("标题：超长后缀部分", 65, (s) => measure(s, 11, true));
  assert.ok(stripped.endsWith("…"));
  assert.ok(!stripped.endsWith("：…"));
});

test("ClusterLayout uses smaller 8px inset padding on narrow clusters", () => {
  const plan = computeClusterLabelPlan({
    text: "核心层",
    rect: { x: 10, y: 20, width: 130, height: 120 },
    topHeadroom: 28,
    baseFontSize: 13,
    measureWidth: measure
  });

  assert.equal(plan.x, 18);
  assert.equal(plan.lines[0], "核心层");
  assert.equal(plan.truncated, false);
});

test("ClusterLayout respects explicit newline when headroom permits and collapses when tight", () => {
  const raw = "第一行分组标题\n第二行补充说明";
  const generous = computeClusterLabelPlan({
    text: raw,
    rect: { x: 0, y: 0, width: 220, height: 180 },
    topHeadroom: 40,
    baseFontSize: 13,
    measureWidth: measure
  });
  assert.deepEqual(generous.lines, ["第一行分组标题", "第二行补充说明"]);
  assert.equal(generous.truncated, false);

  const tight = computeClusterLabelPlan({
    text: raw,
    rect: { x: 0, y: 0, width: 140, height: 140 },
    topHeadroom: 22,
    baseFontSize: 13,
    measureWidth: measure
  });
  assert.equal(tight.lines.length, 1);
  assert.equal(tight.truncated, true);
  assert.ok(tight.lines[0].endsWith("…"));
});
