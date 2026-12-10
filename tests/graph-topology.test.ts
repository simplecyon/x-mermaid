import assert from "node:assert/strict";
import test from "node:test";
import {
  distancePointToBox,
  findNearestBox,
  getClusterNeighborhood,
  getNodeNeighborhood,
  parseFlowchartGraph,
  type Box2D
} from "../src/core/graph-topology.ts";

test("parseFlowchartGraph parses chained Chinese LR edges, pipe/inline labels, and & syntax", () => {
  const source = [
    "flowchart LR",
    "    A[需求输入] -->|解析| B(规划) --> C{确认}",
    "    B -. 异步校验 .-> D[结果]",
    "    E & F ==> G[汇总]"
  ].join("\n");

  const graph = parseFlowchartGraph(source);
  assert.equal(graph.nodes.size, 7);
  assert.equal(graph.nodes.get("A")?.label, "需求输入");
  assert.equal(graph.edges.length, 5);
  assert.deepEqual(
    graph.edges.map((e) => [e.from, e.to, e.label]),
    [
      ["A", "B", "解析"],
      ["B", "C", undefined],
      ["B", "D", "异步校验"],
      ["E", "G", undefined],
      ["F", "G", undefined]
    ]
  );
});

test("parseFlowchartGraph & getNodeNeighborhood handle 1-hop, 2-hop, and subgraph edges", () => {
  const source = [
    "flowchart TB",
    '    subgraph L4["L4 上下文层"]',
    "        L4A[JIT 披露] --> L4B[摘要裁剪]",
    "    end",
    '    subgraph L3["L3 记忆存储"]',
    "        L3A[状态机]",
    "    end",
    "    L4B -->|写入| L3A",
    "    L3A --> Out[行为内化]"
  ].join("\n");

  const graph = parseFlowchartGraph(source);
  assert.equal(graph.clusters.size, 2);
  assert.deepEqual(graph.clusters.get("L4")?.nodeIds, ["L4A", "L4B"]);
  assert.equal(graph.nodes.get("L4A")?.clusterId, "L4");

  const oneHop = getNodeNeighborhood(graph, "L4B", 1);
  assert.deepEqual(Array.from(oneHop.upstreamNodeIds), ["L4A"]);
  assert.deepEqual(Array.from(oneHop.downstreamNodeIds), ["L3A"]);
  assert.equal(oneHop.incomingEdgeIndices.size, 1);
  assert.equal(oneHop.outgoingEdgeIndices.size, 1);

  const twoHop = getNodeNeighborhood(graph, "L4B", 2);
  assert.deepEqual(Array.from(twoHop.downstreamNodeIds), ["L3A", "Out"]);
  assert.equal(twoHop.outgoingEdgeIndices.size, 2);
});

test("getClusterNeighborhood separates internal vs cross-boundary edges and external nodes", () => {
  const source = [
    "flowchart LR",
    '    subgraph G1["接入层"]',
    "        A --> B",
    "    end",
    "    ExtIn --> A",
    "    B --> ExtOut"
  ].join("\n");

  const graph = parseFlowchartGraph(source);
  const cn = getClusterNeighborhood(graph, "G1");
  assert.deepEqual(Array.from(cn.memberNodeIds), ["A", "B"]);
  assert.equal(cn.internalEdgeIndices.size, 1);
  assert.equal(cn.crossEdgeIndices.size, 2);
  assert.deepEqual(Array.from(cn.externalNodeIds).sort(), ["ExtIn", "ExtOut"]);
});

test("findNearestBox prefers inner node over enclosing cluster and respects maxDist", () => {
  const boxes: Box2D[] = [
    { id: "G1", kind: "cluster", left: 10, top: 10, right: 300, bottom: 200 },
    { id: "A", kind: "node", left: 40, top: 50, right: 140, bottom: 100 }
  ];

  assert.equal(distancePointToBox(40, 75, boxes[1]), 0);
  // Point on node border inside cluster -> picks node A
  assert.equal(findNearestBox(144, 75, boxes, 40)?.id, "A");
  // Point right on outer cluster border far from node A -> picks cluster G1
  assert.equal(findNearestBox(298, 180, boxes, 40)?.id, "G1");
  // Point too far away -> null
  assert.equal(findNearestBox(500, 500, boxes, 40), null);
});

test("getNodeNeighborhood records hop depth, cyclic bidirectional nodes, and subgraph endpoints", () => {
  const source = [
    "flowchart LR",
    "    Root[Root] --> A[Stage A] --> B[Target] --> C[Next] --> D[Leaf]",
    "    C --> A",
    '    subgraph SG["Memory Store"]',
    "        M1[Item 1]",
    "    end",
    "    B --> SG"
  ].join("\n");

  const graph = parseFlowchartGraph(source);
  const res = getNodeNeighborhood(graph, "B", 2);

  // Upstream hop depth: A at 1-hop, Root and C (via C --> A) at 2-hop
  assert.equal(res.upstreamByHop.get("A"), 1);
  assert.equal(res.upstreamByHop.get("Root"), 2);
  assert.equal(res.upstreamByHop.get("C"), 2);

  // Downstream hop depth: C and SG at 1-hop, D and A (via C --> A) at 2-hop
  assert.equal(res.downstreamByHop.get("C"), 1);
  assert.equal(res.downstreamByHop.get("SG"), 1);
  assert.equal(res.downstreamByHop.get("D"), 2);
  assert.equal(res.downstreamByHop.get("A"), 2);

  // Cyclic nodes appear in both upstream and downstream sets
  assert.equal(res.upstreamNodeIds.has("A"), true);
  assert.equal(res.downstreamNodeIds.has("A"), true);
  assert.equal(res.upstreamNodeIds.has("C"), true);
  assert.equal(res.downstreamNodeIds.has("C"), true);

  // Edge hop depths
  assert.equal(res.incomingEdgeByHop.get(1), 1); // A --> B
  assert.equal(res.incomingEdgeByHop.get(0), 2); // Root --> A
  assert.equal(res.incomingEdgeByHop.get(4), 2); // C --> A
  assert.equal(res.outgoingEdgeByHop.get(2), 1); // B --> C
  assert.equal(res.outgoingEdgeByHop.get(5), 1); // B --> SG
  assert.equal(res.outgoingEdgeByHop.get(3), 2); // C --> D
});
