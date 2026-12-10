export interface ClusterRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ClusterLabelPlan {
  lines: string[];
  fontSize: number;
  lineHeight: number;
  x: number;
  y: number;
  anchor: "start";
  tightenTracking: boolean;
  truncated: boolean;
}

export interface ClusterLabelPlanInput {
  text: string;
  rect: ClusterRect;
  topHeadroom: number;
  baseFontSize: number;
  measureWidth: (text: string, fontSize: number, tightenTracking: boolean) => number;
}

const TRAILING_STRIP_RE = /[\s：:，,、—\-·\/（(]+$/;
const BREAK_AFTER_RE = /^[\s：:，,、；;）)】》\]—\-·\/|]$/;
const BREAK_BEFORE_RE = /^[（(【\[《]$/;

function isWideCjkChar(code: number): boolean {
  return (
    (code >= 0x4e00 && code <= 0x9fff) ||
    (code >= 0x3400 && code <= 0x4dbf) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0x3000 && code <= 0x303f) ||
    (code >= 0xff00 && code <= 0xffef) ||
    (code >= 0x3040 && code <= 0x30ff) ||
    (code >= 0xac00 && code <= 0xd7af)
  );
}

/**
 * Deterministic text width fallback when SVG getComputedTextLength() is unavailable or zero.
 */
export function estimateTextWidthFallback(text: string, fontSize: number): number {
  let width = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (ch === " " || ch === "\t" || ch === "." || ch === "," || ch === ":" || ch === "|") {
      width += fontSize * 0.32;
    } else if (isWideCjkChar(code)) {
      width += fontSize * 1.0;
    } else if (code >= 65 && code <= 90) {
      width += fontSize * 0.66;
    } else {
      width += fontSize * 0.56;
    }
  }
  return width;
}

/**
 * Truncate a single line to fit maxWidth, stripping dangling separators before appending "…".
 */
export function truncateLineWithEllipsis(
  text: string,
  maxWidth: number,
  measure: (s: string) => number
): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return "…";
  if (measure(clean) <= maxWidth) return clean;

  const chars = Array.from(clean);
  let lo = 0;
  let hi = chars.length;

  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const prefix = chars.slice(0, mid).join("").replace(TRAILING_STRIP_RE, "");
    const candidate = `${prefix}…`;
    if (measure(candidate) <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }

  const finalPrefix = chars.slice(0, lo).join("").replace(TRAILING_STRIP_RE, "");
  return `${finalPrefix}…`;
}

function isNaturalBreakAt(chars: string[], nextIdx: number): boolean {
  if (nextIdx <= 0 || nextIdx >= chars.length) return true;
  const prev = chars[nextIdx - 1];
  const curr = chars[nextIdx];
  if (BREAK_AFTER_RE.test(prev) || BREAK_BEFORE_RE.test(curr)) {
    return true;
  }
  const prevCode = prev.codePointAt(0) ?? 0;
  const currCode = curr.codePointAt(0) ?? 0;
  if (isWideCjkChar(prevCode) || isWideCjkChar(currCode)) {
    return true;
  }
  return false;
}

/**
 * Split text into at most maxLines lines within maxWidth, preferring natural CJK/word breaks.
 */
export function splitTextIntoLines(
  text: string,
  maxWidth: number,
  measure: (s: string) => number,
  maxLines: number
): { lines: string[]; truncated: boolean } {
  const normalized = text.replace(/\r\n?/g, "\n");
  const paragraphs = normalized
    .split("\n")
    .map((p) => p.replace(/[ \t]+/g, " ").trim())
    .filter((p) => p.length > 0);

  if (paragraphs.length === 0 || maxLines <= 0) {
    return { lines: [], truncated: false };
  }

  const lines: string[] = [];
  let truncated = false;

  for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
    let remaining = paragraphs[pIdx];

    while (remaining.length > 0) {
      const isLastSlot = lines.length >= maxLines - 1;
      if (isLastSlot) {
        const restParagraphs = paragraphs.slice(pIdx + 1).join(" ");
        const tailText = restParagraphs ? `${remaining} ${restParagraphs}` : remaining;
        if (measure(tailText) <= maxWidth) {
          lines.push(tailText);
        } else {
          lines.push(truncateLineWithEllipsis(tailText, maxWidth, measure));
          truncated = true;
        }
        return { lines, truncated };
      }

      if (measure(remaining) <= maxWidth) {
        lines.push(remaining);
        remaining = "";
        break;
      }

      const chars = Array.from(remaining);
      let fitCount = 1;
      let lastNaturalIdx = -1;

      for (let i = 1; i <= chars.length; i++) {
        const sub = chars.slice(0, i).join("").trimEnd();
        if (sub.length > 0 && measure(sub) > maxWidth) {
          break;
        }
        fitCount = i;
        if (i < chars.length && isNaturalBreakAt(chars, i)) {
          lastNaturalIdx = i;
        }
      }

      const breakIdx = lastNaturalIdx >= 1 ? lastNaturalIdx : Math.max(1, fitCount);
      const lineStr = chars.slice(0, breakIdx).join("").trim();
      lines.push(lineStr || chars[0]);
      remaining = chars.slice(breakIdx).join("").trimStart();
    }
  }

  return { lines, truncated };
}

function normalizeSingleLine(text: string): string {
  return text.replace(/\r\n?/g, "\n").replace(/\s+/g, " ").trim();
}

/**
 * Compute progressive top-left inset placement and fit plan for a subgraph/cluster title.
 */
export function computeClusterLabelPlan(input: ClusterLabelPlanInput): ClusterLabelPlan {
  const { text, rect, topHeadroom, baseFontSize, measureWidth } = input;
  const hasExplicitBreak = text.replace(/\r\n?/g, "\n").includes("\n");
  const normalized = normalizeSingleLine(text);

  const padX = rect.width < 160 ? 8 : 12;
  const availWidth = Math.max(36, rect.width - padX * 2);
  const x = rect.x + padX;

  const offsetY = Math.min(
    Math.max(12, rect.height - 10),
    Math.max(12, Math.min(18, topHeadroom * 0.5))
  );
  const singleY = rect.y + offsetY;

  // Stage 1: Native 1-line fit
  if (!hasExplicitBreak && measureWidth(normalized, baseFontSize, false) <= availWidth) {
    return {
      lines: [normalized],
      fontSize: baseFontSize,
      lineHeight: Math.round(baseFontSize * 1.25),
      x,
      y: singleY,
      anchor: "start",
      tightenTracking: false,
      truncated: false
    };
  }

  // Stage 2: Gentle shrink + tighter tracking, keeping 1 crisp line
  const minFontSize = Math.max(10, Math.round(baseFontSize * 0.82 * 10) / 10);
  if (!hasExplicitBreak) {
    const minTightWidth = measureWidth(normalized, minFontSize, true);
    if (minTightWidth <= availWidth) {
      const fullTightWidth = measureWidth(normalized, baseFontSize, true);
      let chosenSize =
        fullTightWidth <= availWidth
          ? baseFontSize
          : Math.max(
              minFontSize,
              Math.min(
                baseFontSize,
                Math.floor((baseFontSize * (availWidth / Math.max(1, fullTightWidth))) * 2) / 2
              )
            );
      while (chosenSize > minFontSize && measureWidth(normalized, chosenSize, true) > availWidth) {
        chosenSize = Math.max(minFontSize, Math.round((chosenSize - 0.5) * 10) / 10);
      }
      return {
        lines: [normalized],
        fontSize: chosenSize,
        lineHeight: Math.round(chosenSize * 1.25),
        x,
        y: singleY,
        anchor: "start",
        tightenTracking: true,
        truncated: false
      };
    }
  }

  // Stage 3: 2-line wrap when vertical headroom permits, else 1-line ellipsis
  const wrapFontSize = minFontSize;
  const lineHeight = Math.round(wrapFontSize * 1.28);
  const canWrapTwoLines = topHeadroom >= lineHeight * 2 + 6;

  if (canWrapTwoLines) {
    const split = splitTextIntoLines(
      text,
      availWidth,
      (s) => measureWidth(s, wrapFontSize, true),
      2
    );
    if (split.lines.length >= 2) {
      const topPad = Math.max(4, Math.min(8, Math.floor((topHeadroom - lineHeight * 2) / 2)));
      const y = rect.y + topPad + lineHeight / 2;
      return {
        lines: split.lines,
        fontSize: wrapFontSize,
        lineHeight,
        x,
        y,
        anchor: "start",
        tightenTracking: true,
        truncated: split.truncated
      };
    }
    if (split.lines.length === 1) {
      return {
        lines: split.lines,
        fontSize: wrapFontSize,
        lineHeight,
        x,
        y: singleY,
        anchor: "start",
        tightenTracking: true,
        truncated: split.truncated
      };
    }
  }

  return {
    lines: [
      truncateLineWithEllipsis(normalized, availWidth, (s) => measureWidth(s, wrapFontSize, true))
    ],
    fontSize: wrapFontSize,
    lineHeight,
    x,
    y: singleY,
    anchor: "start",
    tightenTracking: true,
    truncated: true
  };
}
