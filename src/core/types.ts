import type { AtomSelectionOverrides, ColorMode, ResolvedStyle } from "../styles/types.ts";
import type { PersistedDiagramState } from "./state-store.ts";

export type InteractionMode = "idle" | "panning" | "editing" | "fullscreen";

export type MotionMode = "off" | "focus" | "all";

export type UiLanguageSetting = "auto" | "en" | "zh";

export interface InlineEditRequest {
  targetType: "node" | "cluster" | "edge-label";
  element: Element;
  id?: string;
  visibleText?: string;
}

export type DiagramType =
  | "flowchart"
  | "sequence"
  | "state"
  | "class"
  | "er"
  | "mindmap"
  | "gantt"
  | "pie"
  | "gitGraph"
  | "journey"
  | "timeline"
  | "quadrant"
  | "unknown";

export interface SvgMetrics {
  width: number;
  height: number;
  viewBoxMinX: number;
  viewBoxMinY: number;
}

export interface ToolbarSlotItem {
  id: string;
  order: number;
  render: (container: HTMLElement) => void;
}

export interface SourceLocator {
  getScopeKey(): string;
  canWriteBack(): boolean;
  readSource(): Promise<string | null>;
  writeBack(nextSource: string): Promise<boolean>;
}

export interface XMermaidSettings {
  uiLanguage: UiLanguageSetting;
  presetId: string;
  autoSignalDarkInDarkMode: boolean;
  enableAtomOverrides: boolean;
  atomOverrides: AtomSelectionOverrides;
  customPresetsJson: string;
  breakoutEnabled: boolean;
  maxWidthPx: number;
  minHeightPx: number;
  minScale: number;
  wheelZoomByDefault: boolean;
  motionMode: MotionMode;
  motionEnabled: boolean;
  hoverHighlight: boolean;
  focusCenterMode: boolean;
  enabledPlugins: Record<string, boolean>;
}

export interface DiagramContext {
  readonly id: string;
  readonly persistenceKey: string;
  readonly viewMode: "reading" | "live-preview";
  readonly breakoutEl: HTMLElement;
  readonly hostEl: HTMLElement;
  readonly toolbarEl: HTMLElement;
  readonly stageEl: HTMLElement;
  readonly canvasEl: HTMLElement;
  readonly mermaidEl: HTMLElement;
  svgEl: SVGSVGElement;
  source: string;
  diagramType: DiagramType;
  metrics: SvgMetrics;
  colorMode: ColorMode;
  presetOverrideId: string | null;
  motionOverride: MotionMode | null;
  resolvedStyle: ResolvedStyle | null;
  readonly settings: XMermaidSettings;
  readonly locator: SourceLocator;
  getInteractionMode(): InteractionMode;
  setInteractionMode(mode: InteractionMode): void;
  registerToolbarItem(item: ToolbarSlotItem): void;
  addCleanup(cleanup: () => void): void;
  requestRefresh(): void;
  getPluginState<T>(key: string): T | undefined;
  setPluginState<T>(key: string, value: T): void;
  getPersistedState(): PersistedDiagramState | undefined;
  savePersistedState(patch: Partial<PersistedDiagramState>): void;
  migratePersistedState(nextSource: string): void;
  requestInlineEdit(request: InlineEditRequest): void;
  setGlobalSetting<K extends keyof XMermaidSettings>(
    key: K,
    value: XMermaidSettings[K],
    options?: { refresh?: boolean }
  ): void;
}

export interface DiagramPlugin {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  onTransform?(ctx: DiagramContext): void;
  onLayout?(ctx: DiagramContext): void;
  onInteract?(ctx: DiagramContext): void;
  onDestroy?(ctx: DiagramContext): void;
}

export interface RendererAdapter {
  readonly id: string;
  detectDiagramType(source: string, svgEl?: SVGSVGElement): DiagramType;
  extractSvgMetrics(svgEl: SVGSVGElement): SvgMetrics;
}
