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
    return {
      "--xmr-canvas-bg": colors.canvasBg,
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
      // Native Obsidian 1.15+ Pele CSS variables
      "--pele-bg": colors.canvasBg,
      "--pele-fg": colors.nodeText,
      "--pele-muted": colors.clusterLabel,
      "--pele-line": colors.edgeColor,
      "--pele-surface": colors.nodeBg,
      "--pele-surface-alt": colors.clusterBg,
      "--pele-border": colors.nodeBorder,
      "--pele-accent": colors.accentPrimaryBorder,
      "--pele-font": typography.fontFamily,
      "--pele-radius": `${geometry.nodeRadius}px`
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
