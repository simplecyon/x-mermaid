import type { MotionAtom } from "../types.ts";

export const MOTION_ATOMS: MotionAtom[] = [
  {
    id: "gentle-flow",
    name: "Gentle Flow",
    enabledByDefault: true,
    dasharray: "8 6",
    speedSeconds: 1.15,
    opacity: 0.95,
    hoverHighlight: true
  },
  {
    id: "pulse-stream",
    name: "Pulse Stream",
    enabledByDefault: true,
    dasharray: "10 6",
    speedSeconds: 0.8,
    opacity: 1,
    hoverHighlight: true
  },
  {
    id: "static-calm",
    name: "Static Calm",
    enabledByDefault: false,
    dasharray: "7 5",
    speedSeconds: 1.8,
    opacity: 0.9,
    hoverHighlight: true
  }
];
