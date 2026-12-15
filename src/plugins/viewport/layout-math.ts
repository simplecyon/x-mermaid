export interface ViewportCalcInput {
  svgWidth: number;
  svgHeight: number;
  lineWidth: number;
  paneWidth: number;
  breakoutEnabled: boolean;
  maxWidthPx: number;
  minHeightPx: number;
  minScale: number;
  paddingPx: number;
  gutterPx?: number;
  maxStageHeightPx?: number;
  paneLeftPx?: number;
  parentLeftPx?: number;
}

export interface ViewportCalcResult {
  shellWidth: number;
  offsetLeft: number;
  offsetRight: number;
  innerWidth: number;
  fitScale: number;
  initialScale: number;
  stageHeight: number;
  needsPan: boolean;
  initialPanX: number;
  initialPanY: number;
}

export function calculateViewportLayout(input: ViewportCalcInput): ViewportCalcResult {
  const svgW = Math.max(40, input.svgWidth);
  const svgH = Math.max(40, input.svgHeight);
  const lineWidth = Math.max(200, input.lineWidth);
  const paneWidth = Math.max(lineWidth, input.paneWidth);
  const gutterPx = input.gutterPx ?? 48;
  const paddingPx = Math.max(0, input.paddingPx);
  const minHeightPx = Math.max(80, input.minHeightPx);
  const minScale = Math.max(0.2, Math.min(2, input.minScale));
  const maxStageHeightPx = input.maxStageHeightPx ?? 760;

  const availablePaneWidth = Math.max(lineWidth, paneWidth - gutterPx);
  const shellWidth = input.breakoutEnabled
    ? Math.round(Math.min(input.maxWidthPx, availablePaneWidth))
    : Math.round(lineWidth);

  let offsetLeft: number;
  let offsetRight: number;
  if (!input.breakoutEnabled) {
    offsetLeft = 0;
    offsetRight = 0;
  } else if (input.paneLeftPx !== undefined && input.parentLeftPx !== undefined) {
    const targetLeft = Math.max(
      input.paneLeftPx + gutterPx / 2,
      input.paneLeftPx + (paneWidth - shellWidth) / 2
    );
    offsetLeft = Math.round(targetLeft - input.parentLeftPx) || 0;
    offsetRight = Math.round(lineWidth - shellWidth - offsetLeft) || 0;
  } else {
    offsetLeft = Math.round((lineWidth - shellWidth) / 2) || 0;
    offsetRight = Math.round(lineWidth - shellWidth - offsetLeft) || 0;
  }

  const innerWidth = Math.max(120, shellWidth - paddingPx * 2);
  const fitScale = innerWidth / svgW;

  let initialScale: number;
  if (svgW <= innerWidth) {
    if (svgH < minHeightPx) {
      const gentleUp = Math.min(1.15, minHeightPx / svgH, fitScale);
      initialScale = Math.max(1, gentleUp);
    } else {
      initialScale = 1;
    }
  } else {
    const heightFloorScale = Math.min(1.1, minHeightPx / svgH);
    const floorScale = Math.max(minScale, heightFloorScale);
    initialScale = Math.max(fitScale, floorScale);
  }

  initialScale = Number(initialScale.toFixed(4));

  const scaledWidth = svgW * initialScale;
  const scaledHeight = svgH * initialScale;
  const needsPan = scaledWidth > innerWidth + 1;

  const stageHeight = Math.round(
    Math.max(minHeightPx, Math.min(maxStageHeightPx, Math.ceil(scaledHeight + paddingPx * 2)))
  );

  const innerHeight = Math.max(40, stageHeight - paddingPx * 2);
  const initialPanX = needsPan
    ? paddingPx
    : Math.round(paddingPx + Math.max(0, (innerWidth - scaledWidth) / 2));
  const initialPanY = Math.round(
    paddingPx + Math.max(0, (innerHeight - scaledHeight) / 2)
  );

  return {
    shellWidth,
    offsetLeft,
    offsetRight,
    innerWidth,
    fitScale: Number(fitScale.toFixed(4)),
    initialScale,
    stageHeight,
    needsPan,
    initialPanX,
    initialPanY
  };
}

export interface StageFitInput {
  svgWidth: number;
  svgHeight: number;
  stageWidth: number;
  stageHeight: number;
  paddingPx?: number;
  minZoom?: number;
  maxZoom?: number;
}

export function calculateStageFit(input: StageFitInput): FullscreenFitResult {
  const paddingPx = input.paddingPx ?? 20;
  const minZoom = input.minZoom ?? 0.25;
  const maxZoom = input.maxZoom ?? 4.0;

  const safeW = Math.max(1, input.svgWidth);
  const safeH = Math.max(1, input.svgHeight);
  const availW = Math.max(80, input.stageWidth - paddingPx * 2);
  const availH = Math.max(80, input.stageHeight - paddingPx * 2);

  const rawScale = Math.min(availW / safeW, availH / safeH, maxZoom);
  const zoom = Number(Math.max(minZoom, Math.min(maxZoom, rawScale)).toFixed(4));
  const panX = Math.round((input.stageWidth - safeW * zoom) / 2) || 0;
  const panY = Math.round((input.stageHeight - safeH * zoom) / 2) || 0;

  return { zoom, panX, panY };
}

export interface FullscreenFitInput {
  svgWidth: number;
  svgHeight: number;
  stageWidth: number;
  stageHeight: number;
  paddingPx?: number;
  minZoom?: number;
  maxFitZoom?: number;
}

export interface FullscreenFitResult {
  zoom: number;
  panX: number;
  panY: number;
}

export function calculateFullscreenFit(input: FullscreenFitInput): FullscreenFitResult {
  const paddingPx = input.paddingPx ?? 32;
  const minZoom = input.minZoom ?? 0.15;
  const maxFitZoom = input.maxFitZoom ?? 1.35;

  const safeW = Math.max(1, input.svgWidth);
  const safeH = Math.max(1, input.svgHeight);
  const availW = Math.max(120, input.stageWidth - paddingPx * 2);
  const availH = Math.max(120, input.stageHeight - paddingPx * 2);

  const rawScale = Math.min(availW / safeW, availH / safeH, maxFitZoom);
  const zoom = Number(Math.max(minZoom, Math.min(4, rawScale)).toFixed(4));
  const panX = Math.round((input.stageWidth - safeW * zoom) / 2) || 0;
  const panY = Math.round((input.stageHeight - safeH * zoom) / 2) || 0;

  return { zoom, panX, panY };
}

export interface HorizontalWheelPanInput {
  deltaX: number;
  deltaY: number;
  deltaMode?: number;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  panX: number;
  scaledWidth: number;
  stageWidth: number;
  paddingPx?: number;
}

export interface HorizontalWheelPanResult {
  handled: boolean;
  nextPanX: number;
}

/**
 * Resolve horizontal wheel / trackpad / Shift+wheel panning when a diagram overflows horizontally.
 * Pure vertical scrolls without Shift return `handled: false` so normal page scrolling is preserved.
 */
export function computeHorizontalWheelPan(
  input: HorizontalWheelPanInput
): HorizontalWheelPanResult {
  if (input.ctrlKey || input.metaKey) {
    return { handled: false, nextPanX: input.panX };
  }

  const hasHorizontalOverflow =
    input.scaledWidth > input.stageWidth + 2 ||
    input.panX < -2 ||
    input.panX + input.scaledWidth > input.stageWidth + 2;
  if (!hasHorizontalOverflow) {
    return { handled: false, nextPanX: input.panX };
  }

  let rawDelta = 0;
  if (input.shiftKey) {
    rawDelta = Math.abs(input.deltaX) >= Math.abs(input.deltaY) ? input.deltaX : input.deltaY;
  } else if (Math.abs(input.deltaX) > 0 && Math.abs(input.deltaX) >= Math.abs(input.deltaY) * 0.8) {
    rawDelta = input.deltaX;
  } else {
    return { handled: false, nextPanX: input.panX };
  }

  if (rawDelta === 0) {
    return { handled: false, nextPanX: input.panX };
  }

  const deltaPx =
    input.deltaMode === 1
      ? rawDelta * 28
      : input.deltaMode === 2
        ? rawDelta * Math.max(200, input.stageWidth * 0.8)
        : rawDelta;

  const edgePad = Math.max(16, input.paddingPx ?? 20);
  const maxPanX = Math.max(edgePad, input.panX);
  const minPanX = Math.min(input.stageWidth - input.scaledWidth - edgePad, input.panX);
  const nextPanX = Math.max(minPanX, Math.min(maxPanX, input.panX - deltaPx));

  return { handled: true, nextPanX };
}

export const DEFAULT_PELE_LAYOUT_MIN_WIDTH = 800;

/**
 * Keep Pele's observed `.mermaid` container strictly wider than its 640px responsive
 * breakpoint so `gitGraph` stays horizontal and `pie` keeps its legend on the right.
 */
export function computePeleLayoutMinWidth(
  shellWidth: number,
  svgWidth: number,
  floorPx = DEFAULT_PELE_LAYOUT_MIN_WIDTH
): number {
  const safeShell = Number.isFinite(shellWidth) && shellWidth > 0 ? shellWidth : 0;
  const safeSvg = Number.isFinite(svgWidth) && svgWidth > 0 ? svgWidth : 0;
  const safeFloor = Number.isFinite(floorPx) && floorPx > 0 ? floorPx : DEFAULT_PELE_LAYOUT_MIN_WIDTH;
  return Math.ceil(Math.max(safeFloor, safeShell, safeSvg));
}
