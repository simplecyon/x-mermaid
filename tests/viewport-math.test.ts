import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateFullscreenFit,
  calculateStageFit,
  calculateViewportLayout,
  computeHorizontalWheelPan,
  computePeleLayoutMinWidth
} from "../src/plugins/viewport/layout-math.ts";

test("breakout shellWidth caps at maxWidthPx and centers offsetLeft", () => {
  const result = calculateViewportLayout({
    svgWidth: 1000,
    svgHeight: 300,
    lineWidth: 700,
    paneWidth: 1400,
    breakoutEnabled: true,
    maxWidthPx: 1120,
    minHeightPx: 240,
    minScale: 0.75,
    paddingPx: 20
  });

  assert.equal(result.shellWidth, 1120);
  assert.equal(result.offsetLeft, -210);
  assert.equal(result.offsetRight, -210);
  assert.equal(result.offsetLeft + result.shellWidth + result.offsetRight, 700);
  assert.equal(result.initialScale, 1);
  assert.equal(result.needsPan, false);
});

test("wide horizontal flowchart enforces minHeightPx/minScale floor and enables panning", () => {
  const result = calculateViewportLayout({
    svgWidth: 1600,
    svgHeight: 160,
    lineWidth: 700,
    paneWidth: 1200,
    breakoutEnabled: true,
    maxWidthPx: 1120,
    minHeightPx: 240,
    minScale: 0.75,
    paddingPx: 20
  });

  // Available width 1120 - 40 = 1080 -> fitScale = 0.675 < floor (1.1 from 240/160 capped)
  assert.ok(result.initialScale >= 0.75);
  assert.ok(result.stageHeight >= 240);
  assert.equal(result.needsPan, true);
  assert.equal(result.initialPanX, 20);
});

test("compact diagram keeps natural scale 1 without unnecessary panning", () => {
  const result = calculateViewportLayout({
    svgWidth: 420,
    svgHeight: 280,
    lineWidth: 700,
    paneWidth: 1200,
    breakoutEnabled: true,
    maxWidthPx: 1120,
    minHeightPx: 240,
    minScale: 0.75,
    paddingPx: 20
  });

  assert.equal(result.initialScale, 1);
  assert.equal(result.needsPan, false);
  assert.ok(result.initialPanX > 20);
});

test("breakout disabled locks width to lineWidth with zero offset", () => {
  const result = calculateViewportLayout({
    svgWidth: 900,
    svgHeight: 300,
    lineWidth: 700,
    paneWidth: 1400,
    breakoutEnabled: false,
    maxWidthPx: 1120,
    minHeightPx: 240,
    minScale: 0.75,
    paddingPx: 20
  });

  assert.equal(result.shellWidth, 700);
  assert.equal(result.offsetLeft, 0);
  assert.equal(result.offsetRight, 0);
});

test("asymmetric paneLeftPx and parentLeftPx center breakout shell relative to pane and clamp gutter", () => {
  // Suppose pane starts at x=100, width=1400 (center=800).
  // Suppose parent text column starts at x=470 (shifted by left gutter).
  // shellWidth=1120 -> targetLeft = 100 + (1400 - 1120) / 2 = 240 -> offsetLeft = 240 - 470 = -230.
  const centered = calculateViewportLayout({
    svgWidth: 1000,
    svgHeight: 300,
    lineWidth: 700,
    paneWidth: 1400,
    breakoutEnabled: true,
    maxWidthPx: 1120,
    minHeightPx: 240,
    minScale: 0.75,
    paddingPx: 20,
    paneLeftPx: 100,
    parentLeftPx: 470
  });
  assert.equal(centered.shellWidth, 1120);
  assert.equal(centered.offsetLeft, -230);
  assert.equal(centered.offsetRight, -190);
  assert.equal(centered.offsetLeft + centered.shellWidth + centered.offsetRight, 700);

  // If paneLeftPx=100, paneWidth=900, maxWidthPx=1120 -> shellWidth=852, gutter=48 -> targetLeft=124
  const clamped = calculateViewportLayout({
    svgWidth: 1000,
    svgHeight: 300,
    lineWidth: 700,
    paneWidth: 900,
    breakoutEnabled: true,
    maxWidthPx: 1120,
    minHeightPx: 240,
    minScale: 0.75,
    paddingPx: 20,
    gutterPx: 48,
    paneLeftPx: 100,
    parentLeftPx: 200
  });
  assert.equal(clamped.shellWidth, 852);
  assert.equal(clamped.offsetLeft, -76);
  assert.equal(clamped.offsetRight, -76);
  assert.equal(clamped.offsetLeft + clamped.shellWidth + clamped.offsetRight, 700);
});

test("breakout centers shell inside wide lineWidth when Readable Line Length is off", () => {
  const result = calculateViewportLayout({
    svgWidth: 800,
    svgHeight: 300,
    lineWidth: 1400,
    paneWidth: 1400,
    breakoutEnabled: true,
    maxWidthPx: 1120,
    minHeightPx: 240,
    minScale: 0.75,
    paddingPx: 20,
    paneLeftPx: 40,
    parentLeftPx: 40
  });

  assert.equal(result.shellWidth, 1120);
  assert.equal(result.offsetLeft, 140);
  assert.equal(result.offsetRight, 140);
  assert.equal(result.offsetLeft + result.shellWidth + result.offsetRight, 1400);
});

test("calculateStageFit fits both dimensions and centers panX and panY", () => {
  const result = calculateStageFit({
    svgWidth: 800,
    svgHeight: 400,
    stageWidth: 1040,
    stageHeight: 280,
    paddingPx: 20
  });

  // availW = 1000, availH = 240 -> min(1.25, 0.6) = 0.6
  assert.equal(result.zoom, 0.6);
  assert.equal(result.panX, Math.round((1040 - 800 * 0.6) / 2));
  assert.equal(result.panY, Math.round((280 - 400 * 0.6) / 2));
});

test("calculateFullscreenFit scales wide flowchart proportionally and centers inside stage", () => {
  const result = calculateFullscreenFit({
    svgWidth: 2000,
    svgHeight: 600,
    stageWidth: 1400,
    stageHeight: 800
  });

  // availW = 1336, availH = 736 -> 1336 / 2000 = 0.668
  assert.equal(result.zoom, 0.668);
  assert.equal(result.panX, Math.round((1400 - 2000 * 0.668) / 2));
  assert.equal(result.panY, Math.round((800 - 600 * 0.668) / 2));
});

test("calculateFullscreenFit caps compact diagram zoom at maxFitZoom (1.35)", () => {
  const result = calculateFullscreenFit({
    svgWidth: 320,
    svgHeight: 200,
    stageWidth: 1400,
    stageHeight: 800
  });

  assert.equal(result.zoom, 1.35);
  assert.equal(result.panX, Math.round((1400 - 320 * 1.35) / 2));
  assert.equal(result.panY, Math.round((800 - 200 * 1.35) / 2));
});

test("calculateFullscreenFit clamps ultra-wide diagrams at 0.15 floor", () => {
  const result = calculateFullscreenFit({
    svgWidth: 15000,
    svgHeight: 400,
    stageWidth: 1200,
    stageHeight: 700
  });

  assert.equal(result.zoom, 0.15);
});

test("computeHorizontalWheelPan pans wide diagrams horizontally and clamps to padded bounds", () => {
  const panRight = computeHorizontalWheelPan({
    deltaX: 180,
    deltaY: 0,
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    panX: 20,
    scaledWidth: 2000,
    stageWidth: 1000,
    paddingPx: 20
  });
  assert.equal(panRight.handled, true);
  assert.equal(panRight.nextPanX, -160);

  // Clamped at far-right scroll limit (stageWidth - scaledWidth - edgePad = -1020)
  const clampRight = computeHorizontalWheelPan({
    deltaX: 5000,
    deltaY: 0,
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    panX: -900,
    scaledWidth: 2000,
    stageWidth: 1000,
    paddingPx: 20
  });
  assert.equal(clampRight.handled, true);
  assert.equal(clampRight.nextPanX, -1020);

  // Clamped at left edge padding (+20)
  const clampLeft = computeHorizontalWheelPan({
    deltaX: -500,
    deltaY: 0,
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    panX: -40,
    scaledWidth: 2000,
    stageWidth: 1000,
    paddingPx: 20
  });
  assert.equal(clampLeft.handled, true);
  assert.equal(clampLeft.nextPanX, 20);
});

test("computeHorizontalWheelPan supports Shift+vertical wheel and deltaMode=1 line scaling", () => {
  const shiftWheel = computeHorizontalWheelPan({
    deltaX: 0,
    deltaY: 3,
    deltaMode: 1,
    shiftKey: true,
    ctrlKey: false,
    metaKey: false,
    panX: 0,
    scaledWidth: 1800,
    stageWidth: 900,
    paddingPx: 20
  });
  assert.equal(shiftWheel.handled, true);
  assert.equal(shiftWheel.nextPanX, -84);
});

test("computeHorizontalWheelPan passes through vertical scroll, compact diagrams, and Ctrl/Cmd zoom", () => {
  const vertical = computeHorizontalWheelPan({
    deltaX: 0,
    deltaY: 120,
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    panX: 20,
    scaledWidth: 2000,
    stageWidth: 1000
  });
  assert.equal(vertical.handled, false);

  const compact = computeHorizontalWheelPan({
    deltaX: 80,
    deltaY: 0,
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    panX: 40,
    scaledWidth: 600,
    stageWidth: 1000
  });
  assert.equal(compact.handled, false);

  const ctrlZoom = computeHorizontalWheelPan({
    deltaX: 80,
    deltaY: 0,
    shiftKey: false,
    ctrlKey: true,
    metaKey: false,
    panX: 20,
    scaledWidth: 2000,
    stageWidth: 1000
  });
  assert.equal(ctrlZoom.handled, false);
});

test("computePeleLayoutMinWidth stays strictly above Pele's 640px responsive flip breakpoint", () => {
  assert.equal(computePeleLayoutMinWidth(520, 420), 800);
  assert.ok(computePeleLayoutMinWidth(520, 420) > 640);
  assert.equal(computePeleLayoutMinWidth(1040, 440), 1040);
  assert.equal(computePeleLayoutMinWidth(880, 1320.4), 1321);
});
