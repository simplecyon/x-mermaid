const LAYOUT_STYLE_PROPS = new Set([
  "max-width",
  "max-height",
  "min-width",
  "min-height",
  "width",
  "height",
  "transform",
  "margin",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "padding",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left"
]);

/**
 * Strip only layout/sizing inline style properties from an SVG element while preserving
 * CSS custom properties (e.g., Pele's `--_l`, `--_b`, `--pele-line`) and visual attributes.
 */
export function stripLayoutStyleProperties(rawStyle: string): string {
  if (!rawStyle || !rawStyle.trim()) return "";

  const kept: string[] = [];
  for (const decl of rawStyle.split(";")) {
    const trimmed = decl.trim();
    if (!trimmed) continue;
    const colonIdx = trimmed.indexOf(":");
    if (colonIdx === -1) continue;
    const prop = trimmed.slice(0, colonIdx).trim();
    if (!prop.startsWith("--") && LAYOUT_STYLE_PROPS.has(prop.toLowerCase())) {
      continue;
    }
    kept.push(trimmed);
  }
  return kept.join("; ");
}

/**
 * Returns true if two endpoints represent a vertical sequence diagram lifeline.
 */
export function isVerticalLifelineCoords(
  x1: number,
  y1: number,
  x2: number,
  y2: number
): boolean {
  if (
    !Number.isFinite(x1) ||
    !Number.isFinite(y1) ||
    !Number.isFinite(x2) ||
    !Number.isFinite(y2)
  ) {
    return false;
  }
  return Math.abs(x1 - x2) <= 1.5 && Math.abs(y2 - y1) >= 30;
}

/**
 * Returns true if an SVG path `d` attribute draws a single straight vertical line
 * (`M x y1 L x y2`, `M x y1 V y2`, or `M x y1 v dy`), used to detect lifelines across renderers.
 */
export function isVerticalLifelinePathD(d: string): boolean {
  const trimmed = d.trim();
  if (!trimmed) return false;

  const moveL =
    /^M\s*(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)\s+L\s*(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)\s*$/i.exec(
      trimmed
    );
  if (moveL) {
    return isVerticalLifelineCoords(
      Number.parseFloat(moveL[1]),
      Number.parseFloat(moveL[2]),
      Number.parseFloat(moveL[3]),
      Number.parseFloat(moveL[4])
    );
  }

  const moveVAbs =
    /^M\s*(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)\s+V\s*(-?\d+(?:\.\d+)?)\s*$/.exec(
      trimmed
    );
  if (moveVAbs) {
    const x = Number.parseFloat(moveVAbs[1]);
    const y1 = Number.parseFloat(moveVAbs[2]);
    const y2 = Number.parseFloat(moveVAbs[3]);
    return isVerticalLifelineCoords(x, y1, x, y2);
  }

  const moveVRel =
    /^M\s*(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)\s+v\s*(-?\d+(?:\.\d+)?)\s*$/.exec(
      trimmed
    );
  if (moveVRel) {
    const x = Number.parseFloat(moveVRel[1]);
    const y1 = Number.parseFloat(moveVRel[2]);
    const dy = Number.parseFloat(moveVRel[3]);
    return isVerticalLifelineCoords(x, y1, x, y1 + dy);
  }

  return false;
}

/**
 * Group actor boxes sharing the same horizontal X coordinate (top + bottom participant pairs)
 * into deterministic 0-based column indices sorted left-to-right.
 */
export function assignActorColumnIndices(xPositions: number[], tolerance = 18): number[] {
  if (xPositions.length === 0) return [];

  const distinctCols: number[] = [];
  const sorted = [...xPositions].filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  for (const x of sorted) {
    if (distinctCols.length === 0 || x - distinctCols[distinctCols.length - 1] > tolerance) {
      distinctCols.push(x);
    }
  }

  return xPositions.map((x) => {
    if (!Number.isFinite(x) || distinctCols.length === 0) return 0;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < distinctCols.length; i++) {
      const dist = Math.abs(x - distinctCols[i]);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    return bestIdx;
  });
}
