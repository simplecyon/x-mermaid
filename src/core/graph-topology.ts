export interface ParsedNode {
  id: string;
  label?: string;
  clusterId?: string;
}

export interface ParsedEdge {
  index: number;
  from: string;
  to: string;
  label?: string;
  lineIndex: number;
}

export interface ParsedCluster {
  id: string;
  title: string;
  nodeIds: string[];
  lineIndex: number;
}

export interface FlowchartGraph {
  nodes: Map<string, ParsedNode>;
  edges: ParsedEdge[];
  clusters: Map<string, ParsedCluster>;
}

export interface NeighborhoodResult {
  selfIds: Set<string>;
  upstreamNodeIds: Set<string>;
  downstreamNodeIds: Set<string>;
  incomingEdgeIndices: Set<number>;
  outgoingEdgeIndices: Set<number>;
  upstreamByHop: Map<string, 1 | 2>;
  downstreamByHop: Map<string, 1 | 2>;
  incomingEdgeByHop: Map<number, 1 | 2>;
  outgoingEdgeByHop: Map<number, 1 | 2>;
}

export interface ClusterNeighborhoodResult {
  clusterId: string;
  memberNodeIds: Set<string>;
  internalEdgeIndices: Set<number>;
  crossEdgeIndices: Set<number>;
  externalNodeIds: Set<string>;
}

export interface Box2D {
  id: string;
  kind: "node" | "cluster";
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const IGNORED_STATEMENT_RE = /^(%%|classDef\b|class\b|style\b|linkStyle\b|click\b|direction\b|accTitle\b|accDescr\b)/i;
const HEADER_RE = /^(flowchart|graph)\b/i;

const SHAPE_OPEN_CHARS = new Set(["[", "(", "{", ">"]);
const SHAPE_PAIRS: Array<{ open: string; close: string }> = [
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

function cleanLabelText(raw: string): string {
  const trimmed = raw.trim();
  const unwrapped =
    trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')
      ? trimmed.slice(1, -1)
      : trimmed;
  return unwrapped.replace(/<br\s*\/?>/gi, "\n").replace(/#quot;/gi, '"').trim();
}

export function parseSubgraphHeader(
  line: string
): { id: string; title: string } | null {
  const trimmed = line.trim();
  if (!/^subgraph\b/i.test(trimmed)) return null;
  const rest = trimmed.slice("subgraph".length).trim();
  if (!rest) return null;

  // Pattern 1: subgraph id["Title"] or subgraph id [Title]
  const idBracket = /^([A-Za-z0-9_-]+)\s*\[([\s\S]+)\]\s*$/.exec(rest);
  if (idBracket) {
    return {
      id: idBracket[1],
      title: cleanLabelText(idBracket[2]) || idBracket[1]
    };
  }

  // Pattern 2: subgraph "Quoted Title"
  const quoted = /^"([\s\S]+)"\s*$/.exec(rest);
  if (quoted) {
    const title = cleanLabelText(quoted[1]);
    return { id: title, title };
  }

  // Pattern 3: subgraph id Title  OR  subgraph Plain Title
  const bare = cleanLabelText(rest);
  return { id: bare, title: bare };
}

interface ParsedNodeRef {
  id: string;
  label?: string;
  nextCursor: number;
}

function readNodeRef(line: string, start: number): ParsedNodeRef | null {
  let cursor = start;
  while (cursor < line.length && /\s/.test(line[cursor])) cursor++;
  if (cursor >= line.length) return null;

  const idMatch = /^([A-Za-z0-9_-]+)/.exec(line.slice(cursor));
  if (!idMatch) return null;

  const id = idMatch[1];
  cursor += id.length;

  // Strip optional :::className suffix later if present after shape
  let label: string | undefined;
  const ch = line[cursor];
  if (ch && SHAPE_OPEN_CHARS.has(ch)) {
    for (const pair of SHAPE_PAIRS) {
      if (line.startsWith(pair.open, cursor)) {
        const innerStart = cursor + pair.open.length;
        let scan = innerStart;
        let inQuotes = false;
        let closeStart = -1;
        while (scan < line.length) {
          const c = line[scan];
          if (c === '"' && line[scan - 1] !== "\\") {
            inQuotes = !inQuotes;
            scan++;
            continue;
          }
          if (!inQuotes && line.startsWith(pair.close, scan)) {
            closeStart = scan;
            break;
          }
          scan++;
        }
        if (closeStart !== -1) {
          label = cleanLabelText(line.slice(innerStart, closeStart));
          cursor = closeStart + pair.close.length;
        }
        break;
      }
    }
  }

  const classSuffix = /^:::[A-Za-z0-9_-]+/.exec(line.slice(cursor));
  if (classSuffix) {
    cursor += classSuffix[0].length;
  }

  return { id, label, nextCursor: cursor };
}

interface ParsedArrow {
  label?: string;
  nextCursor: number;
}

const PIPE_ARROW_RE =
  /^(?:[A-Za-z0-9_-]+@)?(?:<)?(?:--+>|-\.+->|==+>|~~~+|---+|\.-+-|===+|<--+>|<-+\.+->|<==+>|o--+o|x--+x|--+o|--+x)(?:\|([^|]*)\|)?/;
const INLINE_DASH_ARROW_RE = /^(?:[A-Za-z0-9_-]+@)?--\s+(.+?)\s+--+>/;
const INLINE_DOT_ARROW_RE = /^(?:[A-Za-z0-9_-]+@)?-\.\s+(.+?)\s+\.-+>/;
const INLINE_THICK_ARROW_RE = /^(?:[A-Za-z0-9_-]+@)?==\s+(.+?)\s+==+>/;

function readArrow(line: string, start: number): ParsedArrow | null {
  let cursor = start;
  while (cursor < line.length && /\s/.test(line[cursor])) cursor++;
  if (cursor >= line.length) return null;

  const slice = line.slice(cursor);

  const inlineDash = INLINE_DASH_ARROW_RE.exec(slice);
  if (inlineDash) {
    return {
      label: cleanLabelText(inlineDash[1]),
      nextCursor: cursor + inlineDash[0].length
    };
  }

  const inlineDot = INLINE_DOT_ARROW_RE.exec(slice);
  if (inlineDot) {
    return {
      label: cleanLabelText(inlineDot[1]),
      nextCursor: cursor + inlineDot[0].length
    };
  }

  const inlineThick = INLINE_THICK_ARROW_RE.exec(slice);
  if (inlineThick) {
    return {
      label: cleanLabelText(inlineThick[1]),
      nextCursor: cursor + inlineThick[0].length
    };
  }

  const pipeMatch = PIPE_ARROW_RE.exec(slice);
  if (pipeMatch) {
    return {
      label: pipeMatch[1] !== undefined ? cleanLabelText(pipeMatch[1]) : undefined,
      nextCursor: cursor + pipeMatch[0].length
    };
  }

  return null;
}

function readNodeGroup(line: string, start: number): { refs: ParsedNodeRef[]; nextCursor: number } | null {
  const first = readNodeRef(line, start);
  if (!first) return null;

  const refs: ParsedNodeRef[] = [first];
  let cursor = first.nextCursor;

  while (cursor < line.length) {
    const rest = line.slice(cursor);
    const ampMatch = /^\s*&\s*/.exec(rest);
    if (!ampMatch) break;
    const nextRef = readNodeRef(line, cursor + ampMatch[0].length);
    if (!nextRef) break;
    refs.push(nextRef);
    cursor = nextRef.nextCursor;
  }

  return { refs, nextCursor: cursor };
}

function stripFrontmatterIfPresent(lines: string[]): number {
  let i = 0;
  while (i < lines.length && !lines[i].trim()) i++;
  if (i < lines.length && lines[i].trim() === "---") {
    i++;
    while (i < lines.length && lines[i].trim() !== "---") i++;
    if (i < lines.length && lines[i].trim() === "---") i++;
  }
  return i;
}

export function parseFlowchartGraph(source: string): FlowchartGraph {
  const nodes = new Map<string, ParsedNode>();
  const edges: ParsedEdge[] = [];
  const clusters = new Map<string, ParsedCluster>();
  const clusterStack: string[] = [];

  const ensureNode = (ref: ParsedNodeRef): void => {
    const existing = nodes.get(ref.id);
    const activeClusterId =
      clusterStack.length > 0 ? clusterStack[clusterStack.length - 1] : undefined;

    if (!existing) {
      nodes.set(ref.id, {
        id: ref.id,
        label: ref.label,
        clusterId: activeClusterId
      });
    } else {
      if (ref.label !== undefined && existing.label === undefined) {
        existing.label = ref.label;
      }
      if (activeClusterId && !existing.clusterId) {
        existing.clusterId = activeClusterId;
      }
    }

    if (activeClusterId) {
      const cluster = clusters.get(activeClusterId);
      if (cluster && !cluster.nodeIds.includes(ref.id)) {
        cluster.nodeIds.push(ref.id);
      }
    }
  };

  const lines = source.split(/\r?\n/);
  const startIdx = stripFrontmatterIfPresent(lines);

  for (let i = startIdx; i < lines.length; i++) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();
    if (!trimmed || IGNORED_STATEMENT_RE.test(trimmed) || HEADER_RE.test(trimmed)) {
      continue;
    }

    if (/^end\b/i.test(trimmed)) {
      if (clusterStack.length > 0) {
        clusterStack.pop();
      }
      continue;
    }

    const sub = parseSubgraphHeader(trimmed);
    if (sub) {
      if (!clusters.has(sub.id)) {
        clusters.set(sub.id, {
          id: sub.id,
          title: sub.title,
          nodeIds: [],
          lineIndex: i
        });
      }
      clusterStack.push(sub.id);
      continue;
    }

    // Split semicolon-separated statements on the same line safely (ignoring semicolons inside quotes)
    const segments: string[] = [];
    let segStart = 0;
    let inQuotes = false;
    for (let k = 0; k < rawLine.length; k++) {
      const c = rawLine[k];
      if (c === '"' && rawLine[k - 1] !== "\\") {
        inQuotes = !inQuotes;
      } else if (!inQuotes && c === ";") {
        segments.push(rawLine.slice(segStart, k));
        segStart = k + 1;
      }
    }
    segments.push(rawLine.slice(segStart));

    for (const seg of segments) {
      if (!seg.trim()) continue;
      let cursor = 0;
      let prevGroup = readNodeGroup(seg, cursor);
      if (!prevGroup) continue;

      for (const ref of prevGroup.refs) {
        ensureNode(ref);
      }
      cursor = prevGroup.nextCursor;

      while (cursor < seg.length) {
        const arrow = readArrow(seg, cursor);
        if (!arrow) break;
        const nextGroup = readNodeGroup(seg, arrow.nextCursor);
        if (!nextGroup) break;

        for (const ref of nextGroup.refs) {
          ensureNode(ref);
        }

        for (const src of prevGroup.refs) {
          for (const dst of nextGroup.refs) {
            edges.push({
              index: edges.length,
              from: src.id,
              to: dst.id,
              label: arrow.label,
              lineIndex: i
            });
          }
        }

        prevGroup = nextGroup;
        cursor = nextGroup.nextCursor;
      }
    }
  }

  return { nodes, edges, clusters };
}

export function getNodeNeighborhood(
  graph: FlowchartGraph,
  nodeId: string,
  hops: 1 | 2 = 1
): NeighborhoodResult {
  const selfIds = new Set<string>([nodeId]);
  const nodeInfo = graph.nodes.get(nodeId);
  const selfAliases = new Set<string>([nodeId]);
  if (nodeInfo?.clusterId) {
    selfAliases.add(nodeInfo.clusterId);
  }

  const upstreamNodeIds = new Set<string>();
  const downstreamNodeIds = new Set<string>();
  const incomingEdgeIndices = new Set<number>();
  const outgoingEdgeIndices = new Set<number>();
  const upstreamByHop = new Map<string, 1 | 2>();
  const downstreamByHop = new Map<string, 1 | 2>();
  const incomingEdgeByHop = new Map<number, 1 | 2>();
  const outgoingEdgeByHop = new Map<number, 1 | 2>();

  // Upstream BFS
  let frontierUp = new Set<string>(selfAliases);
  for (let hop = 0; hop < hops; hop++) {
    const hopDepth = (hop + 1) as 1 | 2;
    const nextFrontier = new Set<string>();
    for (const edge of graph.edges) {
      if (frontierUp.has(edge.to) && !selfAliases.has(edge.from)) {
        incomingEdgeIndices.add(edge.index);
        if (!incomingEdgeByHop.has(edge.index)) {
          incomingEdgeByHop.set(edge.index, hopDepth);
        }
        if (!upstreamNodeIds.has(edge.from)) {
          upstreamNodeIds.add(edge.from);
          upstreamByHop.set(edge.from, hopDepth);
          nextFrontier.add(edge.from);
        }
      }
    }
    if (nextFrontier.size === 0) break;
    frontierUp = nextFrontier;
  }

  // Downstream BFS
  let frontierDown = new Set<string>(selfAliases);
  for (let hop = 0; hop < hops; hop++) {
    const hopDepth = (hop + 1) as 1 | 2;
    const nextFrontier = new Set<string>();
    for (const edge of graph.edges) {
      if (frontierDown.has(edge.from) && !selfAliases.has(edge.to)) {
        outgoingEdgeIndices.add(edge.index);
        if (!outgoingEdgeByHop.has(edge.index)) {
          outgoingEdgeByHop.set(edge.index, hopDepth);
        }
        if (!downstreamNodeIds.has(edge.to)) {
          downstreamNodeIds.add(edge.to);
          downstreamByHop.set(edge.to, hopDepth);
          nextFrontier.add(edge.to);
        }
      }
    }
    if (nextFrontier.size === 0) break;
    frontierDown = nextFrontier;
  }

  return {
    selfIds,
    upstreamNodeIds,
    downstreamNodeIds,
    incomingEdgeIndices,
    outgoingEdgeIndices,
    upstreamByHop,
    downstreamByHop,
    incomingEdgeByHop,
    outgoingEdgeByHop
  };
}

export function getClusterNeighborhood(
  graph: FlowchartGraph,
  clusterId: string
): ClusterNeighborhoodResult {
  const cluster = graph.clusters.get(clusterId);
  const memberNodeIds = new Set<string>(cluster?.nodeIds ?? []);
  const internalEdgeIndices = new Set<number>();
  const crossEdgeIndices = new Set<number>();
  const externalNodeIds = new Set<string>();

  const inCluster = (id: string): boolean => id === clusterId || memberNodeIds.has(id);

  for (const edge of graph.edges) {
    const srcIn = inCluster(edge.from);
    const dstIn = inCluster(edge.to);
    if (srcIn && dstIn) {
      internalEdgeIndices.add(edge.index);
    } else if (srcIn || dstIn) {
      crossEdgeIndices.add(edge.index);
      if (!srcIn) externalNodeIds.add(edge.from);
      if (!dstIn) externalNodeIds.add(edge.to);
    }
  }

  return {
    clusterId,
    memberNodeIds,
    internalEdgeIndices,
    crossEdgeIndices,
    externalNodeIds
  };
}

export function distancePointToBox(px: number, py: number, box: Box2D): number {
  const dx = px < box.left ? box.left - px : px > box.right ? px - box.right : 0;
  const dy = py < box.top ? box.top - py : py > box.bottom ? py - box.bottom : 0;
  return Math.hypot(dx, dy);
}

export function findNearestBox(
  px: number,
  py: number,
  boxes: Box2D[],
  maxDist = 42
): Box2D | null {
  let bestNode: { box: Box2D; dist: number } | null = null;
  let bestCluster: { box: Box2D; dist: number } | null = null;

  for (const box of boxes) {
    const dist = distancePointToBox(px, py, box);
    if (dist > maxDist) continue;
    if (box.kind === "node") {
      if (!bestNode || dist < bestNode.dist) {
        bestNode = { box, dist };
      }
    } else {
      if (!bestCluster || dist < bestCluster.dist) {
        bestCluster = { box, dist };
      }
    }
  }

  if (bestNode && bestCluster) {
    return bestNode.dist <= bestCluster.dist + 12 ? bestNode.box : bestCluster.box;
  }

  return bestNode?.box ?? bestCluster?.box ?? null;
}
