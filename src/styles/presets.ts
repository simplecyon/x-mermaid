import type { ThemePreset } from "./types.ts";

export const BUILTIN_PRESETS: ThemePreset[] = [
  {
    id: "editorial-warm",
    name: "Editorial Warm",
    description: "Warm paper canvas with dashed subgraphs and semantic accents.",
    palette: "editorial-warm",
    geometry: "soft-editorial",
    canvas: "paper-solid",
    typography: "cjk-editorial",
    motion: "gentle-flow"
  },
  {
    id: "whiteboard-flow",
    name: "Whiteboard Flow",
    description: "Airy rounded white cards on dot-matrix whiteboard with colorful workflow connectors.",
    palette: "whiteboard-flow",
    geometry: "whiteboard-airy",
    canvas: "subtle-dots",
    typography: "cjk-editorial",
    motion: "gentle-flow"
  },
  {
    id: "sticky-note",
    name: "Sticky Note",
    description: "Pastel sticky cards with vivid left accent bars and soft floating elevation.",
    palette: "sticky-note",
    geometry: "sticky-card",
    canvas: "paper-solid",
    typography: "cjk-editorial",
    motion: "gentle-flow"
  },
  {
    id: "high-contrast",
    name: "High Contrast",
    description: "Warm cream drafting grid with solid charcoal blocks, crisp white text, and orange triggers.",
    palette: "high-contrast",
    geometry: "bold-contrast",
    canvas: "drafting-grid",
    typography: "swiss-grotesk",
    motion: "gentle-flow"
  },
  {
    id: "signal-dark",
    name: "Signal Dark",
    description: "Deep obsidian dot-matrix canvas with sharp hairline frames and electric cobalt signals.",
    palette: "signal-dark",
    geometry: "obsidian-sharp",
    canvas: "subtle-dots",
    typography: "mono-tech",
    motion: "gentle-flow"
  }
];
