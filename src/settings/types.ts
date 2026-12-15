import type { XMermaidSettings } from "../core/types.ts";

export const DEFAULT_SETTINGS: XMermaidSettings = {
  uiLanguage: "auto",
  presetId: "editorial-warm",
  autoSignalDarkInDarkMode: true,
  enableAtomOverrides: false,
  atomOverrides: {},
  customPresetsJson: "[]",
  breakoutEnabled: true,
  maxWidthPx: 1120,
  minHeightPx: 240,
  minScale: 0.75,
  wheelZoomByDefault: false,
  motionMode: "all",
  motionEnabled: true,
  hoverHighlight: true,
  focusCenterMode: false,
  enabledPlugins: {
    theme: true,
    motion: true,
    viewport: true,
    interaction: true,
    "inline-edit": true
  }
};
