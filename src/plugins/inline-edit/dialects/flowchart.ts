import type { InlineEditDialect, NodeLabelLookup, NodeLabelReplaceResult } from "./types.ts";

interface ShapeTokenPair {
  open: string;
  close: string;
}

// Ordered longest-delimiter first so [[...]] matches before [...]
const SHAPE_PAIRS: ShapeTokenPair[] = [
  { open: "[[", close: "]]" },
  { open: "([", close: "])" },
  { open: "((", close: "))" },
  { open: "[(", close: ")]" },
  { open: "{{", close: "}}" },
  { open: "[", close: "]" },
  { open: "(", close: ")" },
  { open: "{", close: "}" },
  { open: ">", close: "]" }
];

const IGNORED_LINE_RE = /^(%%|classDef\b|class\b|style\b|linkStyle\b|click\b|direction\b|subgraph\b|end\b)/i;

interface NodeLabelMatch {
  lineIndex: number;
  labelStart: number; // start index inside line (after open delimiter)
  labelEnd: number; // end index inside line (before close delimiter)
  rawInner: string;
  wasQuoted: boolean;
  displayText: string;
}

export function extractFlowchartNodeId(nodeElOrId: Element | string): string | null {
  if (typeof nodeElOrId === "string") {
    const trimmed = nodeElOrId.trim();
    if (!trimmed) return null;
    const match = /^flowchart-(.+)-\d+$/.exec(trimmed);
    return match ? match[1] : trimmed;
  }

  const dataId = nodeElOrId.getAttribute("data-id");
  if (dataId && dataId.trim()) return dataId.trim();

  const dataNodeId = nodeElOrId.getAttribute("data-node-id");
  if (dataNodeId && dataNodeId.trim()) return dataNodeId.trim();

  const rawId = nodeElOrId.getAttribute("id") ?? "";
  const match = /^flowchart-(.+)-\d+$/.exec(rawId);
  return match ? match[1] : null;
}

export function decodeMermaidLabel(rawInner: string): { text: string; wasQuoted: boolean } {
  const trimmed = rawInner.trim();
  const wasQuoted =
    trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"');
  const unwrapped = wasQuoted ? trimmed.slice(1, -1) : trimmed;
  const text = unwrapped
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/#quot;/gi, '"');
  return { text, wasQuoted };
}

export function formatFlowchartLabel(newText: string, wasQuoted: boolean): string {
  const normalized = newText.replace(/\r\n/g, "\n").replace(/\n/g, "<br/>");
  const needsQuotes =
    wasQuoted ||
    normalized.includes("<br/>") ||
    /[\[\](){}"<>:;|#]/.test(normalized) ||
    normalized !== normalized.trim();

  if (!needsQuotes) {
    return normalized;
  }

  const escaped = normalized.replace(/"/g, "#quot;");
  return `"${escaped}"`;
}

function isIdentChar(ch: string | undefined): boolean {
  if (!ch) return false;
  return /[A-Za-z0-9_-]/.test(ch);
}

function findNodeDefinitionsInLine(
  line: string,
  lineIndex: number,
  nodeId: string
): NodeLabelMatch[] {
  const trimmed = line.trimStart();
  if (!trimmed || IGNORED_LINE_RE.test(trimmed)) {
    return [];
  }

  // Strip trailing inline comment outside quotes if any? Keep simple: skip full-line %% only.
  const matches: NodeLabelMatch[] = [];
  let searchFrom = 0;

  while (searchFrom < line.length) {
    const idx = line.indexOf(nodeId, searchFrom);
    if (idx === -1) break;

    const prevChar = idx > 0 ? line[idx - 1] : undefined;
    const afterIdx = idx + nodeId.length;
    const nextChar = afterIdx < line.length ? line[afterIdx] : undefined;

    // Ensure whole-identifier match (avoid matching A inside AB or A1)
    if (isIdentChar(prevChar) || (nextChar !== undefined && isIdentChar(nextChar))) {
      searchFrom = afterIdx;
      continue;
    }

    // Skip optional spaces between nodeId and shape token? Mermaid requires immediate shape token,
    // though some people write no spaces. Only match immediate shape token to avoid false hits inside labels.
    let matchedPair: ShapeTokenPair | null = null;
    for (const pair of SHAPE_PAIRS) {
      if (line.startsWith(pair.open, afterIdx)) {
        matchedPair = pair;
        break;
      }
    }

    if (!matchedPair) {
      searchFrom = afterIdx;
      continue;
    }

    const innerStart = afterIdx + matchedPair.open.length;
    let cursor = innerStart;
    let inQuotes = false;
    let closeStart = -1;

    while (cursor < line.length) {
      const ch = line[cursor];
      if (ch === '"' && line[cursor - 1] !== "\\") {
        inQuotes = !inQuotes;
        cursor++;
        continue;
      }
      if (!inQuotes && line.startsWith(matchedPair.close, cursor)) {
        closeStart = cursor;
        break;
      }
      cursor++;
    }

    if (closeStart !== -1) {
      const rawInner = line.slice(innerStart, closeStart);
      const decoded = decodeMermaidLabel(rawInner);
      matches.push({
        lineIndex,
        labelStart: innerStart,
        labelEnd: closeStart,
        rawInner,
        wasQuoted: decoded.wasQuoted,
        displayText: decoded.text
      });
      searchFrom = closeStart + matchedPair.close.length;
    } else {
      searchFrom = afterIdx;
    }
  }

  return matches;
}

function collectNodeMatches(source: string, nodeId: string): NodeLabelMatch[] {
  const lines = source.split(/\r?\n/);
  const all: NodeLabelMatch[] = [];
  for (let i = 0; i < lines.length; i++) {
    const lineMatches = findNodeDefinitionsInLine(lines[i], i, nodeId);
    all.push(...lineMatches);
  }
  return all;
}

function normalizeVisibleText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export function findFlowchartNodeByLabelText(
  source: string,
  visibleText: string
): NodeLabelLookup {
  const targetNorm = normalizeVisibleText(visibleText);
  if (!targetNorm) {
    return { status: "not-found", nodeId: "", reason: "Empty node text." };
  }

  const lines = source.split(/\r?\n/);
  const byNodeId = new Map<string, NodeLabelMatch[]>();

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trimStart();
    if (!trimmed || IGNORED_LINE_RE.test(trimmed)) continue;

    // Scan identifier tokens followed immediately by a shape open delimiter
    const idRe = /([A-Za-z0-9_-]+)(?=\[\[|\(\[|\(\(|\[\(|\{\{|\[|\(|\{|>)/g;
    let idMatch: RegExpExecArray | null;
    while ((idMatch = idRe.exec(line)) !== null) {
      const candidateId = idMatch[1];
      if (!byNodeId.has(candidateId)) {
        byNodeId.set(candidateId, findNodeDefinitionsInLine(line, i, candidateId));
      }
    }
  }

  // Re-collect globally for all candidate IDs to catch multi-line duplicates accurately
  const hits: Array<{ nodeId: string; match: NodeLabelMatch }> = [];
  for (const candidateId of byNodeId.keys()) {
    const allMatches = collectNodeMatches(source, candidateId);
    if (allMatches.length !== 1) continue;
    const match = allMatches[0];
    const matchNorm = normalizeVisibleText(match.displayText);
    const compactMatch = matchNorm.replace(/\s+/g, "");
    const compactTarget = targetNorm.replace(/\s+/g, "");
    if (matchNorm === targetNorm || (compactTarget.length > 0 && compactMatch === compactTarget)) {
      hits.push({ nodeId: candidateId, match });
    }
  }

  if (hits.length === 0) {
    return {
      status: "not-found",
      nodeId: "",
      reason: `Could not match node label "${targetNorm}" to a flowchart node.`
    };
  }

  if (hits.length > 1) {
    return {
      status: "ambiguous",
      nodeId: "",
      reason: `Multiple nodes share the label "${targetNorm}"; edit source directly.`
    };
  }

  return {
    status: "found",
    nodeId: hits[0].nodeId,
    currentText: hits[0].match.displayText,
    wasQuoted: hits[0].match.wasQuoted
  };
}

export interface SubgraphTitleLookup {
  status: "found" | "not-found" | "ambiguous";
  clusterId: string;
  currentText?: string;
  reason?: string;
}

export interface EdgeLabelLookup {
  status: "found" | "not-found" | "ambiguous";
  currentText?: string;
  reason?: string;
}

interface SubgraphHeaderMatch {
  lineIndex: number;
  clusterId: string;
  displayText: string;
  wasQuoted: boolean;
  bracketed: boolean;
  labelStart: number;
  labelEnd: number;
}

function collectSubgraphMatches(source: string): SubgraphHeaderMatch[] {
  const lines = source.split(/\r?\n/);
  const matches: SubgraphHeaderMatch[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const subStartMatch = /^(\s*subgraph\s+)(.+?)\s*$/i.exec(line);
    if (!subStartMatch) continue;

    const prefixLen = subStartMatch[1].length;
    const rest = subStartMatch[2];

    const idBracket = /^([A-Za-z0-9_-]+)\s*\[([\s\S]+)\]$/.exec(rest);
    if (idBracket) {
      const openIdx = line.indexOf("[", prefixLen + idBracket[1].length);
      const closeIdx = line.lastIndexOf("]");
      if (openIdx !== -1 && closeIdx > openIdx) {
        const rawInner = line.slice(openIdx + 1, closeIdx);
        const decoded = decodeMermaidLabel(rawInner);
        matches.push({
          lineIndex: i,
          clusterId: idBracket[1],
          displayText: decoded.text,
          wasQuoted: decoded.wasQuoted,
          bracketed: true,
          labelStart: openIdx + 1,
          labelEnd: closeIdx
        });
      }
      continue;
    }

    const decoded = decodeMermaidLabel(rest);
    matches.push({
      lineIndex: i,
      clusterId: decoded.text,
      displayText: decoded.text,
      wasQuoted: decoded.wasQuoted,
      bracketed: false,
      labelStart: prefixLen,
      labelEnd: prefixLen + rest.length
    });
  }

  return matches;
}

function resolveSubgraphMatch(
  source: string,
  clusterId: string | null,
  visibleTitle: string
): { match?: SubgraphHeaderMatch; status: "found" | "not-found" | "ambiguous"; reason?: string } {
  const all = collectSubgraphMatches(source);
  if (all.length === 0) {
    return { status: "not-found", reason: "No subgraph declarations found in source." };
  }

  if (clusterId && clusterId.trim()) {
    const byId = all.filter((m) => m.clusterId === clusterId.trim());
    if (byId.length === 1) {
      return { status: "found", match: byId[0] };
    }
    if (byId.length > 1) {
      return {
        status: "ambiguous",
        reason: `Multiple subgraphs share ID "${clusterId}".`
      };
    }
  }

  const targetNorm = normalizeVisibleText(visibleTitle);
  const compactTarget = targetNorm.replace(/\s+/g, "");
  if (!targetNorm) {
    return { status: "not-found", reason: "Could not resolve subgraph title." };
  }

  const byTitle = all.filter((m) => {
    const norm = normalizeVisibleText(m.displayText);
    return norm === targetNorm || (compactTarget.length > 0 && norm.replace(/\s+/g, "") === compactTarget);
  });

  if (byTitle.length === 1) {
    return { status: "found", match: byTitle[0] };
  }
  if (byTitle.length > 1) {
    return {
      status: "ambiguous",
      reason: `Multiple subgraphs share title "${targetNorm}".`
    };
  }
  return {
    status: "not-found",
    reason: `Could not find subgraph "${clusterId || targetNorm}".`
  };
}

export function findSubgraphTitle(
  source: string,
  clusterId: string | null,
  visibleTitle: string
): SubgraphTitleLookup {
  const res = resolveSubgraphMatch(source, clusterId, visibleTitle);
  if (res.status !== "found" || !res.match) {
    return {
      status: res.status,
      clusterId: clusterId ?? "",
      reason: res.reason
    };
  }
  return {
    status: "found",
    clusterId: res.match.clusterId,
    currentText: res.match.displayText
  };
}

export function replaceSubgraphTitle(
  source: string,
  clusterId: string | null,
  visibleTitle: string,
  newTitle: string
): NodeLabelReplaceResult {
  const res = resolveSubgraphMatch(source, clusterId, visibleTitle);
  if (res.status !== "found" || !res.match) {
    return {
      ok: false,
      reason: res.reason ?? "Could not locate subgraph header."
    };
  }

  const match = res.match;
  const eol = source.includes("\r\n") ? "\r\n" : "\n";
  const lines = source.split(/\r?\n/);
  const line = lines[match.lineIndex];

  const normalized = newTitle.replace(/\r\n/g, "\n").replace(/\n/g, "<br/>");
  const formatted = match.bracketed
    ? formatFlowchartLabel(newTitle, match.wasQuoted)
    : match.wasQuoted || normalized.includes("<br/>") || /[\[\](){}"<>:;|#]/.test(normalized)
      ? `"${normalized.replace(/"/g, "#quot;")}"`
      : normalized;

  lines[match.lineIndex] =
    line.slice(0, match.labelStart) + formatted + line.slice(match.labelEnd);

  return {
    ok: true,
    nextSource: lines.join(eol),
    previousText: match.displayText
  };
}

interface EdgeLabelMatch {
  lineIndex: number;
  labelStart: number;
  labelEnd: number;
  displayText: string;
  wasQuoted: boolean;
  kind: "pipe" | "inline";
}

const EDGE_PIPE_LABEL_RE =
  /(?:[A-Za-z0-9_-]+@)?(?:<)?(?:--+>|-\.+->|==+>|~~~+|---+|\.-+-|===+|<--+>|<-+\.+->|<==+>|o--+o|x--+x|--+o|--+x)\|([^|]*)\|/g;
const EDGE_INLINE_LABEL_RE =
  /(?:[A-Za-z0-9_-]+@)?(?:--\s+(.+?)\s+--+>|-\.\s+(.+?)\s+\.-+>|==\s+(.+?)\s+==+>|--\s+(.+?)\s+---+)/g;

function collectEdgeLabelMatches(source: string): EdgeLabelMatch[] {
  const lines = source.split(/\r?\n/);
  const matches: EdgeLabelMatch[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trimStart();
    if (!trimmed || IGNORED_LINE_RE.test(trimmed)) continue;

    EDGE_PIPE_LABEL_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = EDGE_PIPE_LABEL_RE.exec(line)) !== null) {
      const full = m[0];
      const inner = m[1];
      const pipeOffset = full.lastIndexOf(`|${inner}|`);
      if (pipeOffset !== -1) {
        const labelStart = m.index + pipeOffset + 1;
        const labelEnd = labelStart + inner.length;
        const decoded = decodeMermaidLabel(inner);
        matches.push({
          lineIndex: i,
          labelStart,
          labelEnd,
          displayText: decoded.text,
          wasQuoted: decoded.wasQuoted,
          kind: "pipe"
        });
      }
    }

    EDGE_INLINE_LABEL_RE.lastIndex = 0;
    while ((m = EDGE_INLINE_LABEL_RE.exec(line)) !== null) {
      const inner = m[1] ?? m[2] ?? m[3] ?? m[4];
      if (inner === undefined) continue;
      const innerOffset = m[0].indexOf(inner);
      if (innerOffset !== -1) {
        const labelStart = m.index + innerOffset;
        const labelEnd = labelStart + inner.length;
        const decoded = decodeMermaidLabel(inner);
        matches.push({
          lineIndex: i,
          labelStart,
          labelEnd,
          displayText: decoded.text,
          wasQuoted: decoded.wasQuoted,
          kind: "inline"
        });
      }
    }
  }

  return matches;
}

function lineMatchesEndpoints(
  line: string,
  match: EdgeLabelMatch,
  endpoints: { from?: string; to?: string }
): boolean {
  const before = line.slice(0, match.labelStart);
  const after = line.slice(match.labelEnd);
  if (endpoints.from) {
    const escaped = endpoints.from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (!new RegExp(`(?:^|[^A-Za-z0-9_-])${escaped}(?:[^A-Za-z0-9_-]|$)`).test(before)) {
      return false;
    }
  }
  if (endpoints.to) {
    const escaped = endpoints.to.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (!new RegExp(`(?:^|[^A-Za-z0-9_-])${escaped}(?:[^A-Za-z0-9_-]|$)`).test(after)) {
      return false;
    }
  }
  return true;
}

function resolveEdgeLabelMatch(
  source: string,
  visibleText: string,
  endpoints?: { from?: string; to?: string }
): { match?: EdgeLabelMatch; status: "found" | "not-found" | "ambiguous"; reason?: string } {
  const targetNorm = normalizeVisibleText(visibleText);
  const compactTarget = targetNorm.replace(/\s+/g, "");
  if (!targetNorm) {
    return { status: "not-found", reason: "Empty edge label." };
  }

  const lines = source.split(/\r?\n/);
  const all = collectEdgeLabelMatches(source).filter((m) => {
    const norm = normalizeVisibleText(m.displayText);
    return norm === targetNorm || (compactTarget.length > 0 && norm.replace(/\s+/g, "") === compactTarget);
  });

  if (all.length === 0) {
    return {
      status: "not-found",
      reason: `Could not find edge label "${targetNorm}".`
    };
  }

  if (all.length === 1) {
    return { status: "found", match: all[0] };
  }

  if (endpoints && (endpoints.from || endpoints.to)) {
    const narrowed = all.filter((m) => lineMatchesEndpoints(lines[m.lineIndex], m, endpoints));
    if (narrowed.length === 1) {
      return { status: "found", match: narrowed[0] };
    }
  }

  return {
    status: "ambiguous",
    reason: `Multiple edges share label "${targetNorm}"; edit source directly.`
  };
}

export function findEdgeLabel(
  source: string,
  visibleText: string,
  endpoints?: { from?: string; to?: string }
): EdgeLabelLookup {
  const res = resolveEdgeLabelMatch(source, visibleText, endpoints);
  if (res.status !== "found" || !res.match) {
    return { status: res.status, reason: res.reason };
  }
  return { status: "found", currentText: res.match.displayText };
}

export function replaceEdgeLabel(
  source: string,
  visibleText: string,
  newText: string,
  endpoints?: { from?: string; to?: string }
): NodeLabelReplaceResult {
  const res = resolveEdgeLabelMatch(source, visibleText, endpoints);
  if (res.status !== "found" || !res.match) {
    return { ok: false, reason: res.reason ?? "Could not locate edge label." };
  }

  const match = res.match;
  const eol = source.includes("\r\n") ? "\r\n" : "\n";
  const lines = source.split(/\r?\n/);
  const line = lines[match.lineIndex];

  const normalized = newText.replace(/\r\n/g, "\n").replace(/\n/g, "<br/>");
  const needsQuotes =
    match.wasQuoted ||
    normalized.includes("<br/>") ||
    /[|"\[\]{}<>]/.test(normalized);
  const formatted = needsQuotes
    ? `"${normalized.replace(/"/g, "#quot;")}"`
    : normalized;

  lines[match.lineIndex] =
    line.slice(0, match.labelStart) + formatted + line.slice(match.labelEnd);

  return {
    ok: true,
    nextSource: lines.join(eol),
    previousText: match.displayText
  };
}

export class FlowchartDialect implements InlineEditDialect {
  readonly diagramType = "flowchart" as const;

  extractNodeId(nodeEl: Element): string | null {
    return extractFlowchartNodeId(nodeEl);
  }

  findNodeLabel(source: string, nodeId: string): NodeLabelLookup {
    if (!nodeId.trim()) {
      return { status: "not-found", nodeId, reason: "Missing node id." };
    }

    const matches = collectNodeMatches(source, nodeId);
    if (matches.length === 0) {
      return {
        status: "not-found",
        nodeId,
        reason: `Could not find a label definition for node "${nodeId}".`
      };
    }

    if (matches.length > 1) {
      return {
        status: "ambiguous",
        nodeId,
        reason: `Node "${nodeId}" has ${matches.length} label definitions; skipped to avoid unintended edits.`
      };
    }

    return {
      status: "found",
      nodeId,
      currentText: matches[0].displayText,
      wasQuoted: matches[0].wasQuoted
    };
  }

  replaceNodeLabel(source: string, nodeId: string, newText: string): NodeLabelReplaceResult {
    const matches = collectNodeMatches(source, nodeId);
    if (matches.length === 0) {
      return {
        ok: false,
        reason: `Could not find a label definition for node "${nodeId}".`
      };
    }
    if (matches.length > 1) {
      return {
        ok: false,
        reason: `Node "${nodeId}" has multiple label definitions; edit source directly.`
      };
    }

    const match = matches[0];
    const eol = source.includes("\r\n") ? "\r\n" : "\n";
    const lines = source.split(/\r?\n/);
    const targetLine = lines[match.lineIndex];
    const formatted = formatFlowchartLabel(newText, match.wasQuoted);

    lines[match.lineIndex] =
      targetLine.slice(0, match.labelStart) +
      formatted +
      targetLine.slice(match.labelEnd);

    return {
      ok: true,
      nextSource: lines.join(eol),
      previousText: match.displayText
    };
  }
}
