import { CANVAS_ATOMS } from "./atoms/canvases.ts";
import { GEOMETRY_ATOMS } from "./atoms/geometries.ts";
import { MOTION_ATOMS } from "./atoms/motions.ts";
import { PALETTE_ATOMS } from "./atoms/palettes.ts";
import { TYPOGRAPHY_ATOMS } from "./atoms/typographies.ts";
import { BUILTIN_PRESETS } from "./presets.ts";
import type {
  AtomSelectionOverrides,
  CanvasAtom,
  ColorMode,
  GeometryAtom,
  MotionAtom,
  PaletteAtom,
  PaletteColors,
  ResolvedStyle,
  ThemePreset,
  ThemePresetOverrides,
  TypographyAtom
} from "./types.ts";

export interface CustomPresetsParseResult {
  presets: ThemePreset[];
  error?: string;
}

export const AUTO_DARK_PRESET_ID = "signal-dark";

export interface EffectivePresetInput {
  defaultPresetId: string;
  colorMode: ColorMode;
  autoSignalDarkInDarkMode: boolean;
  presetOverrideId?: string | null;
}

/**
 * Resolve the active preset ID for a diagram:
 * 1. Explicit per-diagram override (`presetOverrideId`)
 * 2. `signal-dark` when Obsidian is in dark mode and `autoSignalDarkInDarkMode` is enabled
 * 3. Global default preset (`defaultPresetId`)
 */
export function resolveEffectivePresetId(input: EffectivePresetInput): string {
  if (input.presetOverrideId) {
    return input.presetOverrideId;
  }
  if (input.colorMode === "dark" && input.autoSignalDarkInDarkMode) {
    return AUTO_DARK_PRESET_ID;
  }
  return input.defaultPresetId;
}

export function parseHexColor(color: string): { r: number; g: number; b: number } | null {
  const trimmed = color.trim();
  const shortMatch = /^#([0-9a-fA-F]{3})$/.exec(trimmed);
  if (shortMatch) {
    const h = shortMatch[1];
    return {
      r: Number.parseInt(h[0] + h[0], 16),
      g: Number.parseInt(h[1] + h[1], 16),
      b: Number.parseInt(h[2] + h[2], 16)
    };
  }
  const fullMatch = /^#([0-9a-fA-F]{6})$/.exec(trimmed);
  if (fullMatch) {
    const h = fullMatch[1];
    return {
      r: Number.parseInt(h.slice(0, 2), 16),
      g: Number.parseInt(h.slice(2, 4), 16),
      b: Number.parseInt(h.slice(4, 6), 16)
    };
  }
  return null;
}

export function computeRelativeLuminance(hex: string): number | null {
  const rgb = parseHexColor(hex);
  if (!rgb) return null;
  const toLinear = (c: number): number => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(rgb.r) + 0.7152 * toLinear(rgb.g) + 0.0722 * toLinear(rgb.b);
}

/**
 * Resolve readable text color for elements rendered directly on the canvas surface
 * (titles, legends, edge labels, ER/Quadrant/Gantt outer labels) when node fills
 * have inverted polarity compared to the canvas background (e.g. High Contrast Light).
 */
export function resolveCanvasTextColor(colors: PaletteColors): string {
  const bgLum = computeRelativeLuminance(colors.canvasBg);
  const nodeTextLum = computeRelativeLuminance(colors.nodeText);
  if (bgLum === null || nodeTextLum === null) {
    return colors.nodeText;
  }

  const lightOnLight = bgLum > 0.45 && nodeTextLum > 0.65;
  const darkOnDark = bgLum < 0.2 && nodeTextLum < 0.2;
  if (!lightOnLight && !darkOnDark) {
    return colors.nodeText;
  }

  const labelLum = computeRelativeLuminance(colors.clusterLabel);
  if (labelLum !== null) {
    const okContrast = bgLum > 0.45 ? labelLum < 0.35 : labelLum > 0.5;
    if (okContrast) return colors.clusterLabel;
  }
  return bgLum > 0.45 ? "#18181B" : "#F3F4F6";
}

/**
 * Resolve Obsidian 1.15+ Pele CSS variables so `--pele-fg` always maintains readable contrast
 * against `--pele-bg`, `--pele-surface`, and `--pele-surface-alt` across all presets & modes.
 */
export function resolvePeleVariables(style: ResolvedStyle): Record<string, string> {
  const { colors, geometry, typography, presetId, mode } = style;
  const canvasText = resolveCanvasTextColor(colors);
  const canvasLum = computeRelativeLuminance(colors.canvasBg);
  const nodeLum = computeRelativeLuminance(colors.nodeBg);

  const isDarkCanvas = canvasLum !== null ? canvasLum < 0.2 : mode === "dark";
  const isInvertedSurface =
    canvasLum !== null &&
    nodeLum !== null &&
    ((canvasLum > 0.45 && nodeLum < 0.2) || (canvasLum < 0.2 && nodeLum > 0.45));

  const peleMuted = presetId === "signal-dark" ? "#94A3B8" : colors.clusterLabel;
  const peleLine = presetId === "signal-dark" ? "#64748B" : colors.edgeColor;
  const peleSurface =
    presetId === "signal-dark"
      ? "#151924"
      : isInvertedSurface
        ? "#F4EFE2"
        : colors.nodeBg;
  const peleSurfaceAlt =
    presetId === "signal-dark"
      ? "#1C2232"
      : isInvertedSurface
        ? "#EAE2CE"
        : presetId === "whiteboard-flow"
          ? isDarkCanvas
            ? "#1E293B"
            : "#F1F5F9"
          : presetId === "sticky-note"
            ? isDarkCanvas
              ? "#232014"
              : "#FFFDF2"
            : presetId === "high-contrast" && isDarkCanvas
              ? "#1E1E22"
              : isDarkCanvas
                ? "#24221E"
                : "#E8E5DC";
  const peleBorder =
    presetId === "signal-dark"
      ? "#3B465E"
      : isInvertedSurface
        ? "#C8BFA8"
        : presetId === "sticky-note" && !isDarkCanvas
          ? "#C4AD54"
          : presetId === "whiteboard-flow" && !isDarkCanvas
            ? "#CBD5E1"
            : colors.nodeBorder;

  const series = isDarkCanvas
    ? ["#38BDF8", "#FB923C", "#34D399", "#F472B6", "#A78BFA", "#FBBF24", "#2DD4BF", "#60A5FA"]
    : ["#2563EB", "#EA580C", "#16A34A", "#DC2626", "#7C3AED", "#D97706", "#0D9488", "#0284C7"];

  return {
    "--pele-bg": colors.canvasBg,
    "--pele-fg": canvasText,
    "--pele-muted": peleMuted,
    "--pele-line": peleLine,
    "--pele-surface": peleSurface,
    "--pele-surface-alt": peleSurfaceAlt,
    "--pele-border": peleBorder,
    "--pele-accent": colors.accentPrimaryBorder,
    "--pele-font": typography.fontFamily,
    "--pele-font-mono": 'ui-monospace, "SFMono-Regular", Menlo, Monaco, "PingFang SC", monospace',
    "--pele-radius": `${geometry.nodeRadius}px`,
    "--pele-fg-on-light": "#18181B",
    "--pele-fg-on-dark": "#F8FAFC",
    "--pele-series-1": series[0],
    "--pele-series-2": series[1],
    "--pele-series-3": series[2],
    "--pele-series-4": series[3],
    "--pele-series-5": series[4],
    "--pele-series-6": series[5],
    "--pele-series-7": series[6],
    "--pele-series-8": series[7]
  };
}

export function computeDashCycle(dasharray: string): number {
  const nums = dasharray
    .trim()
    .split(/[\s,]+/)
    .map((n) => Number.parseFloat(n))
    .filter((n) => Number.isFinite(n) && n > 0);

  if (nums.length === 0) return 28;
  const patternSum = nums.reduce((acc, n) => acc + n, 0);
  // If odd number of entries, SVG repeats pattern twice to form one full cycle
  const baseCycle = nums.length % 2 === 1 ? patternSum * 2 : patternSum;
  // Use 2x cycle so speed feels smooth across short/long dash patterns
  return Math.max(12, Math.round(baseCycle * 2));
}

export function parseCustomPresetsJson(raw: string): CustomPresetsParseResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { presets: [] };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { presets: [], error: `Invalid JSON: ${message}` };
  }

  if (!Array.isArray(parsed)) {
    return { presets: [], error: "Custom presets JSON must be an array of preset objects." };
  }

  const items: unknown[] = parsed;
  const validPresets: ThemePreset[] = [];
  for (let i = 0; i < items.length; i++) {
    const item: unknown = items[i];
    if (typeof item !== "object" || item === null) {
      return { presets: [], error: `Preset at index ${i} must be an object.` };
    }
    const record = item as Record<string, unknown>;
    if (typeof record.id !== "string" || !record.id.trim()) {
      return { presets: [], error: `Preset at index ${i} requires a non-empty string "id".` };
    }
    if (typeof record.name !== "string" || !record.name.trim()) {
      return { presets: [], error: `Preset "${record.id}" requires a non-empty string "name".` };
    }
    validPresets.push(item as ThemePreset);
  }

  return { presets: validPresets };
}

function mergeOverrides(
  base: ThemePresetOverrides | undefined,
  next: ThemePresetOverrides | undefined
): ThemePresetOverrides | undefined {
  if (!base && !next) return undefined;
  return {
    colors: {
      light: { ...(base?.colors?.light ?? {}), ...(next?.colors?.light ?? {}) },
      dark: { ...(base?.colors?.dark ?? {}), ...(next?.colors?.dark ?? {}) }
    },
    geometry: { ...(base?.geometry ?? {}), ...(next?.geometry ?? {}) },
    canvas: { ...(base?.canvas ?? {}), ...(next?.canvas ?? {}) },
    typography: { ...(base?.typography ?? {}), ...(next?.typography ?? {}) },
    motion: { ...(base?.motion ?? {}), ...(next?.motion ?? {}) }
  };
}

export class StyleRegistry {
  private readonly palettes = new Map<string, PaletteAtom>();
  private readonly geometries = new Map<string, GeometryAtom>();
  private readonly canvases = new Map<string, CanvasAtom>();
  private readonly typographies = new Map<string, TypographyAtom>();
  private readonly motions = new Map<string, MotionAtom>();
  private readonly builtinPresets = new Map<string, ThemePreset>();
  private readonly customPresets = new Map<string, ThemePreset>();

  constructor() {
    for (const p of PALETTE_ATOMS) this.palettes.set(p.id, p);
    for (const g of GEOMETRY_ATOMS) this.geometries.set(g.id, g);
    for (const c of CANVAS_ATOMS) this.canvases.set(c.id, c);
    for (const t of TYPOGRAPHY_ATOMS) this.typographies.set(t.id, t);
    for (const m of MOTION_ATOMS) this.motions.set(m.id, m);
    for (const preset of BUILTIN_PRESETS) this.builtinPresets.set(preset.id, preset);
  }

  setCustomPresets(presets: ThemePreset[]): void {
    this.customPresets.clear();
    for (const preset of presets) {
      this.customPresets.set(preset.id, preset);
    }
  }

  listPresets(): ThemePreset[] {
    const merged = new Map<string, ThemePreset>(this.builtinPresets);
    for (const [id, preset] of this.customPresets) {
      merged.set(id, preset);
    }
    return Array.from(merged.values());
  }

  listPalettes(): PaletteAtom[] {
    return Array.from(this.palettes.values());
  }

  listGeometries(): GeometryAtom[] {
    return Array.from(this.geometries.values());
  }

  listCanvases(): CanvasAtom[] {
    return Array.from(this.canvases.values());
  }

  listTypographies(): TypographyAtom[] {
    return Array.from(this.typographies.values());
  }

  listMotions(): MotionAtom[] {
    return Array.from(this.motions.values());
  }

  getPreset(id: string): ThemePreset | undefined {
    return this.customPresets.get(id) ?? this.builtinPresets.get(id);
  }

  resolve(
    presetId: string,
    mode: ColorMode,
    atomOverrides?: AtomSelectionOverrides
  ): ResolvedStyle {
    const fallbackPreset = BUILTIN_PRESETS[0];
    const requested = this.getPreset(presetId) ?? fallbackPreset;
    const flattened = this.flattenPreset(requested);

    const paletteId = atomOverrides?.palette ?? flattened.palette ?? fallbackPreset.palette!;
    const geometryId = atomOverrides?.geometry ?? flattened.geometry ?? fallbackPreset.geometry!;
    const canvasId = atomOverrides?.canvas ?? flattened.canvas ?? fallbackPreset.canvas!;
    const typographyId = atomOverrides?.typography ?? flattened.typography ?? fallbackPreset.typography!;
    const motionId = atomOverrides?.motion ?? flattened.motion ?? fallbackPreset.motion!;

    const paletteAtom = this.palettes.get(paletteId) ?? PALETTE_ATOMS[0];
    const geometryAtom = this.geometries.get(geometryId) ?? GEOMETRY_ATOMS[0];
    const canvasAtom = this.canvases.get(canvasId) ?? CANVAS_ATOMS[0];
    const typographyAtom = this.typographies.get(typographyId) ?? TYPOGRAPHY_ATOMS[0];
    const motionAtom = this.motions.get(motionId) ?? MOTION_ATOMS[0];

    const colors: PaletteColors = {
      ...paletteAtom[mode],
      ...(flattened.overrides?.colors?.[mode] ?? {})
    };

    const geometry: GeometryAtom = {
      ...geometryAtom,
      ...(flattened.overrides?.geometry ?? {})
    };

    const canvas: CanvasAtom = {
      ...canvasAtom,
      ...(flattened.overrides?.canvas ?? {})
    };

    const typography: TypographyAtom = {
      ...typographyAtom,
      ...(flattened.overrides?.typography ?? {})
    };

    const motion: MotionAtom = {
      ...motionAtom,
      ...(flattened.overrides?.motion ?? {})
    };

    return {
      presetId: flattened.id,
      presetName: flattened.name,
      mode,
      colors,
      geometry,
      canvas,
      typography,
      motion
    };
  }

  toCssVariables(style: ResolvedStyle): Record<string, string> {
    const { colors, geometry, canvas, typography, motion } = style;
    const canvasText = resolveCanvasTextColor(colors);
    const peleVars = resolvePeleVariables(style);
    return {
      "--xmr-canvas-bg": colors.canvasBg,
      "--xmr-canvas-text": canvasText,
      "--xmr-canvas-border": canvas.showBorder ? colors.canvasBorder : "transparent",
      "--xmr-canvas-pattern-color": colors.canvasPatternColor,
      "--xmr-canvas-pattern-size": `${canvas.patternSize}px`,
      "--xmr-canvas-radius": `${geometry.canvasRadius}px`,
      "--xmr-canvas-padding": `${geometry.canvasPadding}px`,
      "--xmr-node-bg": colors.nodeBg,
      "--xmr-node-border": colors.nodeBorder,
      "--xmr-node-text": colors.nodeText,
      "--xmr-node-radius": `${geometry.nodeRadius}px`,
      "--xmr-node-stroke-width": `${geometry.nodeStrokeWidth}px`,
      "--xmr-accent-primary-bg": colors.accentPrimaryBg,
      "--xmr-accent-primary-border": colors.accentPrimaryBorder,
      "--xmr-accent-primary-text": colors.accentPrimaryText,
      "--xmr-accent-decision-bg": colors.accentDecisionBg,
      "--xmr-accent-decision-border": colors.accentDecisionBorder,
      "--xmr-accent-decision-text": colors.accentDecisionText,
      "--xmr-accent-focus-bg": colors.accentFocusBg,
      "--xmr-accent-focus-border": colors.accentFocusBorder,
      "--xmr-accent-focus-text": colors.accentFocusText,
      "--xmr-cluster-bg": colors.clusterBg,
      "--xmr-cluster-border": colors.clusterBorder,
      "--xmr-cluster-label": colors.clusterLabel,
      "--xmr-cluster-radius": `${geometry.clusterRadius}px`,
      "--xmr-cluster-stroke-width": `${geometry.clusterStrokeWidth}px`,
      "--xmr-cluster-dasharray": geometry.clusterDasharray,
      "--xmr-edge-color": colors.edgeColor,
      "--xmr-edge-stroke-width": `${geometry.edgeStrokeWidth}px`,
      "--xmr-edge-label-bg": colors.edgeLabelBg,
      "--xmr-edge-label-text": colors.edgeLabelText,
      "--xmr-font-family": typography.fontFamily,
      "--xmr-node-font-weight": String(typography.nodeFontWeight),
      "--xmr-cluster-font-weight": String(typography.clusterFontWeight),
      "--xmr-letter-spacing": typography.letterSpacing,
      "--xmr-motion-dasharray": motion.dasharray,
      "--xmr-motion-cycle": String(computeDashCycle(motion.dasharray)),
      "--xmr-motion-speed": `${motion.speedSeconds}s`,
      "--xmr-motion-opacity": String(motion.opacity),
      "--xmr-pele-bg": peleVars["--pele-bg"],
      "--xmr-pele-fg": peleVars["--pele-fg"],
      "--xmr-pele-muted": peleVars["--pele-muted"],
      "--xmr-pele-line": peleVars["--pele-line"],
      "--xmr-pele-surface": peleVars["--pele-surface"],
      "--xmr-pele-surface-alt": peleVars["--pele-surface-alt"],
      "--xmr-pele-border": peleVars["--pele-border"],
      ...peleVars
    };
  }

  private flattenPreset(preset: ThemePreset): ThemePreset {
    const chain: ThemePreset[] = [];
    const visited = new Set<string>();
    let current: ThemePreset | undefined = preset;

    while (current && !visited.has(current.id)) {
      visited.add(current.id);
      chain.unshift(current);
      current = current.extends ? this.getPreset(current.extends) : undefined;
    }

    let acc: ThemePreset = {
      id: preset.id,
      name: preset.name
    };

    for (const item of chain) {
      acc = {
        ...acc,
        ...item,
        id: preset.id,
        name: preset.name,
        overrides: mergeOverrides(acc.overrides, item.overrides)
      };
    }

    return acc;
  }
}
