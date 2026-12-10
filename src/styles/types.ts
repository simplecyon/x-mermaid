export type ColorMode = "light" | "dark";

export interface PaletteColors {
  canvasBg: string;
  canvasBorder: string;
  canvasPatternColor: string;
  nodeBg: string;
  nodeBorder: string;
  nodeText: string;
  accentPrimaryBg: string;
  accentPrimaryBorder: string;
  accentPrimaryText: string;
  accentDecisionBg: string;
  accentDecisionBorder: string;
  accentDecisionText: string;
  accentFocusBg: string;
  accentFocusBorder: string;
  accentFocusText: string;
  clusterBg: string;
  clusterBorder: string;
  clusterLabel: string;
  edgeColor: string;
  edgeLabelBg: string;
  edgeLabelText: string;
}

export interface PaletteAtom {
  id: string;
  name: string;
  light: PaletteColors;
  dark: PaletteColors;
}

export interface GeometryAtom {
  id: string;
  name: string;
  canvasRadius: number;
  canvasPadding: number;
  nodeRadius: number;
  nodeStrokeWidth: number;
  nodeShadow: "none" | "soft";
  clusterRadius: number;
  clusterStrokeWidth: number;
  clusterDasharray: string;
  edgeStrokeWidth: number;
}

export interface CanvasAtom {
  id: string;
  name: string;
  pattern: "none" | "dots" | "grid";
  patternSize: number;
  showBorder: boolean;
}

export interface TypographyAtom {
  id: string;
  name: string;
  fontFamily: string;
  nodeFontWeight: number;
  clusterFontWeight: number;
  letterSpacing: string;
}

export interface MotionAtom {
  id: string;
  name: string;
  enabledByDefault: boolean;
  dasharray: string;
  speedSeconds: number;
  opacity: number;
  hoverHighlight: boolean;
}

export interface ThemePresetOverrides {
  colors?: Partial<Record<ColorMode, Partial<PaletteColors>>>;
  geometry?: Partial<Omit<GeometryAtom, "id" | "name">>;
  canvas?: Partial<Omit<CanvasAtom, "id" | "name">>;
  typography?: Partial<Omit<TypographyAtom, "id" | "name">>;
  motion?: Partial<Omit<MotionAtom, "id" | "name">>;
}

export interface ThemePreset {
  id: string;
  name: string;
  description?: string;
  extends?: string;
  palette?: string;
  geometry?: string;
  canvas?: string;
  typography?: string;
  motion?: string;
  overrides?: ThemePresetOverrides;
}

export interface AtomSelectionOverrides {
  palette?: string;
  geometry?: string;
  canvas?: string;
  typography?: string;
  motion?: string;
}

export interface ResolvedStyle {
  presetId: string;
  presetName: string;
  mode: ColorMode;
  colors: PaletteColors;
  geometry: GeometryAtom;
  canvas: CanvasAtom;
  typography: TypographyAtom;
  motion: MotionAtom;
}
