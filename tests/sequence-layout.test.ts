import test from "node:test";
import assert from "node:assert/strict";
import {
  assignActorColumnIndices,
  isVerticalLifelineCoords,
  isVerticalLifelinePathD,
  stripLayoutStyleProperties
} from "../src/plugins/theme/sequence-layout.ts";

test("isVerticalLifelineCoords detects vertical lifelines and rejects horizontal or short segments", () => {
  assert.equal(isVerticalLifelineCoords(120, 45, 120, 420), true);
  assert.equal(isVerticalLifelineCoords(120, 45, 121.2, 420), true);
  assert.equal(isVerticalLifelineCoords(120, 120, 320, 120), false);
  assert.equal(isVerticalLifelineCoords(120, 45, 120, 60), false);
  assert.equal(isVerticalLifelineCoords(Number.NaN, 45, 120, 420), false);
});

test("isVerticalLifelinePathD parses straight vertical M/L/V/v paths and ignores curves or multi-segment edges", () => {
  assert.equal(isVerticalLifelinePathD("M 75 45 L 75 380"), true);
  assert.equal(isVerticalLifelinePathD("M75,45 V380"), true);
  assert.equal(isVerticalLifelinePathD("M 75 45 v 260"), true);
  assert.equal(isVerticalLifelinePathD("M 75 120 L 240 120"), false);
  assert.equal(isVerticalLifelinePathD("M 75 120 L 140 120 L 140 160 L 75 160"), false);
  assert.equal(isVerticalLifelinePathD("M 75 45 C 120 45 120 120 75 120"), false);
});

test("stripLayoutStyleProperties removes sizing/transform props while preserving Pele CSS custom properties", () => {
  const input =
    "max-width: 720px; --_bg: #ffffff; --_l: var(--pele-line, #333); width: 100%; transform: scale(1); --pele-fg: #111;";
  const cleaned = stripLayoutStyleProperties(input);
  assert.equal(cleaned.includes("max-width"), false);
  assert.equal(cleaned.includes("width: 100%"), false);
  assert.equal(cleaned.includes("transform"), false);
  assert.equal(cleaned.includes("--_bg: #ffffff"), true);
  assert.equal(cleaned.includes("--_l: var(--pele-line, #333)"), true);
  assert.equal(cleaned.includes("--pele-fg: #111"), true);

  assert.equal(stripLayoutStyleProperties("max-width: 600px; height: auto;"), "");
});

test("assignActorColumnIndices pairs top and bottom actor boxes into matching column indices", () => {
  // Top row (x = 80, 260, 440) + Bottom row (x = 81, 259, 441)
  const cols = assignActorColumnIndices([80, 260, 440, 81, 259, 441]);
  assert.deepEqual(cols, [0, 1, 2, 0, 1, 2]);
});
