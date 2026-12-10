export interface RectLike {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface BarPlacementInput {
  hostRect: RectLike;
  stageRect: RectLike;
  targetRect: RectLike;
  barWidth: number;
  barHeight: number;
  toolbarRect?: RectLike | null;
  marginPx?: number;
  gapPx?: number;
}

export interface BarPlacementResult {
  offstage: boolean;
  left: number;
  top: number;
  placement: "top" | "bottom";
  caretX: number;
}

function rectsOverlap(
  aLeft: number,
  aTop: number,
  aRight: number,
  aBottom: number,
  bLeft: number,
  bTop: number,
  bRight: number,
  bBottom: number
): boolean {
  return aLeft < bRight && aRight > bLeft && aTop < bBottom && aBottom > bTop;
}

export function computeFloatingBarPosition(input: BarPlacementInput): BarPlacementResult {
  const marginPx = input.marginPx ?? 8;
  const gapPx = input.gapPx ?? 10;
  const { hostRect, stageRect, targetRect, barWidth, barHeight, toolbarRect } = input;

  const offstage =
    targetRect.right < stageRect.left + 8 ||
    targetRect.left > stageRect.right - 8 ||
    targetRect.bottom < stageRect.top + 8 ||
    targetRect.top > stageRect.bottom - 8;

  const targetCenterHostX = targetRect.left - hostRect.left + targetRect.width / 2;
  const maxLeft = Math.max(marginPx, hostRect.width - barWidth - marginPx);
  const left = Math.round(Math.max(marginPx, Math.min(targetCenterHostX - barWidth / 2, maxLeft)));

  const topY = targetRect.top - hostRect.top - barHeight - gapPx;
  const bottomY = targetRect.bottom - hostRect.top + gapPx;
  const maxTop = Math.max(marginPx, hostRect.height - barHeight - marginPx);

  const topFits = topY >= marginPx;
  const bottomFits = bottomY + barHeight <= hostRect.height - marginPx;

  let topCollidesToolbar = false;
  if (toolbarRect && toolbarRect.width > 0 && toolbarRect.height > 0) {
    const tbLeft = toolbarRect.left - hostRect.left - 4;
    const tbTop = toolbarRect.top - hostRect.top - 4;
    const tbRight = toolbarRect.right - hostRect.left + 4;
    const tbBottom = toolbarRect.bottom - hostRect.top + 4;
    topCollidesToolbar = rectsOverlap(
      left,
      topY,
      left + barWidth,
      topY + barHeight,
      tbLeft,
      tbTop,
      tbRight,
      tbBottom
    );
  }

  let placement: "top" | "bottom";
  let rawTop: number;

  if (topFits && !topCollidesToolbar) {
    placement = "top";
    rawTop = topY;
  } else if (bottomFits) {
    placement = "bottom";
    rawTop = bottomY;
  } else if (topFits) {
    placement = "top";
    rawTop = topY;
  } else {
    placement = "bottom";
    rawTop = bottomY;
  }

  const top = Math.round(Math.max(marginPx, Math.min(rawTop, maxTop)));
  const rawCaret = targetCenterHostX - left;
  const maxCaret = Math.max(14, barWidth - 14);
  const caretX = Math.round(Math.max(14, Math.min(rawCaret, maxCaret)));

  return {
    offstage,
    left,
    top,
    placement,
    caretX
  };
}
