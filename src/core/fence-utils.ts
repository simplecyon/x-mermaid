export interface MermaidFenceMatch {
  lineStart: number;
  lineEnd: number;
  source: string;
}

const OPENING_FENCE_RE = /^(\s*)(`{3,}|~{3,})\s*mermaid(?:\s+.*)?$/i;

function isMatchingClosingFence(line: string, fenceChar: string, fenceLen: number): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  const re = fenceChar === "`" ? /^`{3,}$/ : /^~{3,}$/;
  return re.test(trimmed) && trimmed.length >= fenceLen;
}

export function listAllMermaidFences(lines: string[]): MermaidFenceMatch[] {
  const blocks: MermaidFenceMatch[] = [];
  let i = 0;

  while (i < lines.length) {
    const openMatch = OPENING_FENCE_RE.exec(lines[i]);
    if (!openMatch) {
      i++;
      continue;
    }

    const fenceToken = openMatch[2];
    const fenceChar = fenceToken[0];
    const fenceLen = fenceToken.length;
    let closeLine = -1;

    for (let j = i + 1; j < lines.length; j++) {
      if (isMatchingClosingFence(lines[j], fenceChar, fenceLen)) {
        closeLine = j;
        break;
      }
    }

    if (closeLine !== -1) {
      blocks.push({
        lineStart: i,
        lineEnd: closeLine,
        source: lines.slice(i + 1, closeLine).join("\n")
      });
      i = closeLine + 1;
    } else {
      i++;
    }
  }

  return blocks;
}

export function matchMermaidFenceBySignature(
  lines: string[],
  nodeIds: string[],
  nodeTexts: string[]
): MermaidFenceMatch | null {
  const blocks = listAllMermaidFences(lines);
  if (blocks.length === 0) return null;
  if (blocks.length === 1) return blocks[0];

  const cleanIds = nodeIds.map((s) => s.trim()).filter(Boolean);
  const cleanTexts = nodeTexts
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => s.length >= 2);

  let best: MermaidFenceMatch | null = null;
  let bestScore = 0;
  let tie = false;

  for (const block of blocks) {
    let score = 0;
    const normalizedSrc = block.source.replace(/\s+/g, " ");
    for (const id of cleanIds) {
      const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (new RegExp(`(?:^|[^A-Za-z0-9_-])${escaped}(?:[^A-Za-z0-9_-]|$)`).test(block.source)) {
        score += 3;
      }
    }
    for (const txt of cleanTexts) {
      if (normalizedSrc.includes(txt)) {
        score += 2;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      best = block;
      tie = false;
    } else if (score > 0 && score === bestScore) {
      tie = true;
    }
  }

  return bestScore > 0 && !tie ? best : null;
}

export function findEnclosingMermaidFence(
  lines: string[],
  anchorLine: number
): MermaidFenceMatch | null {
  if (lines.length === 0) return null;
  const clampedAnchor = Math.max(0, Math.min(anchorLine, lines.length - 1));

  const blocks = listAllMermaidFences(lines);

  for (const block of blocks) {
    if (clampedAnchor >= block.lineStart && clampedAnchor <= block.lineEnd) {
      return block;
    }
  }

  // Fallback: closest block within 2 lines (CodeMirror widgets sometimes map slightly past closing fence)
  let best: MermaidFenceMatch | null = null;
  let bestDist = Infinity;
  for (const block of blocks) {
    const dist =
      clampedAnchor < block.lineStart
        ? block.lineStart - clampedAnchor
        : clampedAnchor - block.lineEnd;
    if (dist <= 2 && dist < bestDist) {
      bestDist = dist;
      best = block;
    }
  }

  return best;
}

export function replaceFencedMermaidBody(
  docText: string,
  lineStart: number,
  lineEnd: number,
  newSource: string
): string | null {
  if (lineStart < 0 || lineEnd <= lineStart) return null;

  const eol = docText.includes("\r\n") ? "\r\n" : "\n";
  const lines = docText.split(/\r?\n/);

  if (lineEnd >= lines.length) return null;

  const openLine = lines[lineStart];
  const openMatch = OPENING_FENCE_RE.exec(openLine);
  if (!openMatch) return null;

  const fenceToken = openMatch[2];
  if (!isMatchingClosingFence(lines[lineEnd], fenceToken[0], fenceToken.length)) {
    return null;
  }

  const normalizedBody = newSource.replace(/\r\n/g, "\n").replace(/\n$/, "");
  const bodyLines = normalizedBody.length > 0 ? normalizedBody.split("\n") : [];

  const nextLines = [
    ...lines.slice(0, lineStart + 1),
    ...bodyLines,
    ...lines.slice(lineEnd)
  ];

  return nextLines.join(eol);
}
