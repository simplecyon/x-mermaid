import assert from "node:assert/strict";
import test from "node:test";
import { computeFloatingBarPosition, type RectLike } from "../src/plugins/interaction/bar-placement.ts";

function makeRect(left: number, top: number, width: number, height: number): RectLike {
  return {
    left,
    top,
    right: left + width,
    bottom: top + height,
    width,
    height
  };
}

test("computeFloatingBarPosition places bar centered above target with centered caret", () => {
  const hostRect = makeRect(0, 0, 800, 400);
  const stageRect = makeRect(0, 0, 800, 400);
  const targetRect = makeRect(350, 180, 100, 44);

  const res = computeFloatingBarPosition({
    hostRect,
    stageRect,
    targetRect,
    barWidth: 240,
    barHeight: 32
  });

  assert.equal(res.offstage, false);
  assert.equal(res.placement, "top");
  assert.equal(res.left, 280);
  assert.equal(res.top, 138);
  assert.equal(res.caretX, 120);
});

test("computeFloatingBarPosition flips to bottom when near top edge or colliding with toolbar", () => {
  const hostRect = makeRect(0, 0, 800, 400);
  const stageRect = makeRect(0, 0, 800, 400);

  // Case 1: too close to top edge
  const nearTop = computeFloatingBarPosition({
    hostRect,
    stageRect,
    targetRect: makeRect(350, 20, 100, 44),
    barWidth: 240,
    barHeight: 32
  });
  assert.equal(nearTop.placement, "bottom");
  assert.equal(nearTop.top, 74);

  // Case 2: plenty of top space, but collides with visible top-right toolbar
  const toolbarRect = makeRect(460, 8, 300, 34);
  const collidesToolbar = computeFloatingBarPosition({
    hostRect,
    stageRect,
    targetRect: makeRect(520, 62, 100, 44),
    barWidth: 240,
    barHeight: 32,
    toolbarRect
  });
  assert.equal(collidesToolbar.placement, "bottom");
  assert.equal(collidesToolbar.top, 116);
});

test("computeFloatingBarPosition clamps horizontal bounds while tracking target with caretX", () => {
  const hostRect = makeRect(100, 50, 600, 400);
  const stageRect = makeRect(100, 50, 600, 400);

  // Target near left edge -> bar left clamps to 8, caretX shifts toward left side (>=14)
  const leftEdge = computeFloatingBarPosition({
    hostRect,
    stageRect,
    targetRect: makeRect(105, 220, 40, 40),
    barWidth: 240,
    barHeight: 32
  });
  assert.equal(leftEdge.left, 8);
  assert.equal(leftEdge.caretX, 17);

  // Target near right edge -> bar left clamps to 600 - 240 - 8 = 352, caretX shifts right (<=226)
  const rightEdge = computeFloatingBarPosition({
    hostRect,
    stageRect,
    targetRect: makeRect(660, 220, 36, 40),
    barWidth: 240,
    barHeight: 32
  });
  assert.equal(rightEdge.left, 352);
  assert.equal(rightEdge.caretX, 226);
});

test("computeFloatingBarPosition marks target offstage when panned outside stageRect", () => {
  const hostRect = makeRect(0, 0, 800, 400);
  const stageRect = makeRect(0, 0, 800, 400);

  const offLeft = computeFloatingBarPosition({
    hostRect,
    stageRect,
    targetRect: makeRect(-120, 150, 100, 40),
    barWidth: 240,
    barHeight: 32
  });
  assert.equal(offLeft.offstage, true);

  const offBottom = computeFloatingBarPosition({
    hostRect,
    stageRect,
    targetRect: makeRect(300, 410, 100, 40),
    barWidth: 240,
    barHeight: 32
  });
  assert.equal(offBottom.offstage, true);
});
