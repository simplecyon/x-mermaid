import type { TypographyAtom } from "../types.ts";

export const TYPOGRAPHY_ATOMS: TypographyAtom[] = [
  {
    id: "cjk-editorial",
    name: "CJK Editorial Sans",
    fontFamily:
      '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif',
    nodeFontWeight: 500,
    clusterFontWeight: 600,
    letterSpacing: "0.01em"
  },
  {
    id: "swiss-grotesk",
    name: "Swiss Grotesk",
    fontFamily:
      '"Inter", "Helvetica Neue", Helvetica, "PingFang SC", "Noto Sans SC", sans-serif',
    nodeFontWeight: 500,
    clusterFontWeight: 700,
    letterSpacing: "-0.005em"
  },
  {
    id: "mono-tech",
    name: "Technical Mono",
    fontFamily:
      'ui-monospace, "SFMono-Regular", Menlo, Monaco, "PingFang SC", monospace',
    nodeFontWeight: 500,
    clusterFontWeight: 600,
    letterSpacing: "-0.025em"
  }
];
