import type { CanvasAtom } from "../types.ts";

export const CANVAS_ATOMS: CanvasAtom[] = [
  {
    id: "paper-solid",
    name: "Paper Solid",
    pattern: "none",
    patternSize: 16,
    showBorder: true
  },
  {
    id: "subtle-dots",
    name: "Subtle Dots",
    pattern: "dots",
    patternSize: 16,
    showBorder: true
  },
  {
    id: "drafting-grid",
    name: "Drafting Grid",
    pattern: "grid",
    patternSize: 26,
    showBorder: true
  }
];
