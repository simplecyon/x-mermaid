import type { GeometryAtom } from "../types.ts";

export const GEOMETRY_ATOMS: GeometryAtom[] = [
  {
    id: "soft-editorial",
    name: "Soft Editorial",
    canvasRadius: 12,
    canvasPadding: 20,
    nodeRadius: 8,
    nodeStrokeWidth: 1.1,
    nodeShadow: "none",
    clusterRadius: 12,
    clusterStrokeWidth: 1,
    clusterDasharray: "4 3",
    edgeStrokeWidth: 1.5
  },
  {
    id: "whiteboard-airy",
    name: "Whiteboard Airy",
    canvasRadius: 14,
    canvasPadding: 24,
    nodeRadius: 12,
    nodeStrokeWidth: 1.1,
    nodeShadow: "soft",
    clusterRadius: 14,
    clusterStrokeWidth: 1,
    clusterDasharray: "4 4",
    edgeStrokeWidth: 1.75
  },
  {
    id: "sticky-card",
    name: "Sticky Card",
    canvasRadius: 14,
    canvasPadding: 24,
    nodeRadius: 10,
    nodeStrokeWidth: 1,
    nodeShadow: "soft",
    clusterRadius: 12,
    clusterStrokeWidth: 1,
    clusterDasharray: "4 3",
    edgeStrokeWidth: 1.6
  },
  {
    id: "bold-contrast",
    name: "Bold Contrast",
    canvasRadius: 10,
    canvasPadding: 24,
    nodeRadius: 6,
    nodeStrokeWidth: 1.2,
    nodeShadow: "none",
    clusterRadius: 14,
    clusterStrokeWidth: 1.25,
    clusterDasharray: "5 4",
    edgeStrokeWidth: 1.6
  },
  {
    id: "obsidian-sharp",
    name: "Obsidian Sharp",
    canvasRadius: 8,
    canvasPadding: 24,
    nodeRadius: 0,
    nodeStrokeWidth: 1,
    nodeShadow: "none",
    clusterRadius: 0,
    clusterStrokeWidth: 1,
    clusterDasharray: "none",
    edgeStrokeWidth: 1.4
  }
];
