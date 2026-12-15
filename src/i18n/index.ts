import type { UiLanguageSetting } from "../core/types.ts";

export type ResolvedLocale = "en" | "zh";

type HostLocaleDetector = () => string | null | undefined;

let hostLocaleDetector: HostLocaleDetector | null = null;

export function setHostLocaleDetector(detector: HostLocaleDetector | null): void {
  hostLocaleDetector = detector;
}

export function resolveLocale(setting: UiLanguageSetting = "auto"): ResolvedLocale {
  if (setting === "zh" || setting === "en") {
    return setting;
  }

  let detected: string | null | undefined;
  if (hostLocaleDetector) {
    try {
      detected = hostLocaleDetector();
    } catch {
      detected = undefined;
    }
  }

  if (!detected) {
    try {
      detected = globalThis.navigator?.language;
    } catch {
      detected = undefined;
    }
  }

  const normalized = (detected ?? "en").trim().toLowerCase();
  return normalized.startsWith("zh") ? "zh" : "en";
}

export interface UiMessages {
  commands: {
    toggleMotion: string;
    toggleFocusCenter: string;
    cyclePreset: string;
  };
  notices: {
    motionState: (enabled: boolean) => string;
    focusCenterState: (enabled: boolean) => string;
    presetChanged: (name: string) => string;
  };
  toolbar: {
    switchPreset: string;
    flowOn: string;
    flowOff: string;
    focusCenterOn: string;
    focusCenterOff: string;
    zoomOut: string;
    resetZoom: string;
    zoomIn: string;
    fitDiagram: string;
    wheelZoomOn: string;
    wheelZoomOff: string;
    fullscreen: string;
  };
  fullscreen: {
    fallbackTitle: string;
    closeTitle: string;
    closeAria: string;
    zoomOutTitle: string;
    zoomInTitle: string;
    reset100Title: string;
    fitTitle: string;
    hint: string;
    meta: (nodes: number, edges: number) => string;
  };
  selectionBar: {
    fallbackAria: string;
    editNode: string;
    editCluster: string;
    copy: string;
    copied: string;
    clearSelectionTitle: string;
    clearSelectionAria: string;
    clusterBadge: (members: number, crossEdges: number) => string;
  };
  inlineEdit: {
    cannotWriteBack: string;
    unsupportedType: (diagramType: string) => string;
    cannotLocateNode: string;
    cannotEditCluster: string;
    cannotEditEdgeLabel: string;
    writeBackFailed: string;
    pillNode: string;
    pillCluster: string;
    pillEdge: string;
    edgeLabelTitle: string;
    hint: string;
    cancel: string;
    save: string;
  };
  settings: {
    generalHeading: string;
    languageName: string;
    languageDesc: string;
    languageAuto: string;
    languageEn: string;
    languageZh: string;
    visualHeading: string;
    presetName: string;
    presetDesc: string;
    autoSignalDarkName: string;
    autoSignalDarkDesc: string;
    mixAtomsName: string;
    mixAtomsDesc: string;
    fromPreset: string;
    paletteAtom: string;
    geometryAtom: string;
    canvasAtom: string;
    typographyAtom: string;
    motionAtom: string;
    customPresetsName: string;
    customPresetsDesc: string;
    customJsonError: (error: string) => string;
    customJsonLoaded: (count: number) => string;
    viewportHeading: string;
    breakoutName: string;
    breakoutDesc: string;
    maxWidthName: string;
    maxWidthDesc: string;
    maxWidthError: string;
    minHeightName: string;
    minHeightDesc: string;
    minHeightError: string;
    minScaleName: string;
    minScaleDesc: string;
    minScaleError: string;
    wheelZoomName: string;
    wheelZoomDesc: string;
    motionHeading: string;
    motionName: string;
    motionDesc: string;
    focusCenterName: string;
    focusCenterDesc: string;
    hoverHighlightName: string;
    hoverHighlightDesc: string;
    capabilitiesHeading: string;
    plugins: Record<string, { name: string; description: string }>;
  };
}

const EN_MESSAGES: UiMessages = {
  commands: {
    toggleMotion: "Toggle flowing edge animation",
    toggleFocusCenter: "Toggle focus center mode",
    cyclePreset: "Cycle visual style preset"
  },
  notices: {
    motionState: (enabled) => `X-Mermaid: Flow animation ${enabled ? "on" : "off"}`,
    focusCenterState: (enabled) => `X-Mermaid: Focus center mode ${enabled ? "on" : "off"}`,
    presetChanged: (name) => `X-Mermaid: Preset "${name}"`
  },
  toolbar: {
    switchPreset: "Switch theme",
    flowOn: "Flow: On",
    flowOff: "Flow: Off",
    focusCenterOn: "Focus center: On",
    focusCenterOff: "Focus center: Off",
    zoomOut: "Zoom out",
    resetZoom: "Reset zoom",
    zoomIn: "Zoom in",
    fitDiagram: "Fit diagram",
    wheelZoomOn: "Mouse wheel zoom: On",
    wheelZoomOff: "Mouse wheel zoom: Off",
    fullscreen: "Fullscreen"
  },
  fullscreen: {
    fallbackTitle: "Preview",
    closeTitle: "Exit fullscreen (Esc)",
    closeAria: "Exit fullscreen",
    zoomOutTitle: "Zoom out (-)",
    zoomInTitle: "Zoom in (+)",
    reset100Title: "Reset to 100% (0)",
    fitTitle: "Fit diagram (F)",
    hint: "Click to trace · Scroll to zoom · Drag to pan · Double-click to fit · Esc to exit",
    meta: (nodes, edges) => `${nodes} nodes · ${edges} edges`
  },
  selectionBar: {
    fallbackAria: "Element actions",
    editNode: "Edit",
    editCluster: "Edit title",
    copy: "Copy",
    copied: "Copied",
    clearSelectionTitle: "Clear selection (Esc)",
    clearSelectionAria: "Clear selection",
    clusterBadge: (members, crossEdges) => `${members} nodes · ${crossEdges} cross`
  },
  inlineEdit: {
    cannotWriteBack: "Current view cannot write back to source",
    unsupportedType: (diagramType) => `Inline editing is not supported for "${diagramType}" diagrams yet`,
    cannotLocateNode: "Could not locate node",
    cannotEditCluster: "Could not edit this group title",
    cannotEditEdgeLabel: "Could not edit this edge label",
    writeBackFailed: "Failed to write changes back to note",
    pillNode: "Node",
    pillCluster: "Group",
    pillEdge: "Edge",
    edgeLabelTitle: "Label",
    hint: "Enter to save · Shift+Enter for newline",
    cancel: "Cancel",
    save: "Save"
  },
  settings: {
    generalHeading: "General",
    languageName: "Interface language",
    languageDesc: "Choose the language for X-Mermaid toolbars, notices, and settings.",
    languageAuto: "Auto (follow Obsidian)",
    languageEn: "English",
    languageZh: "简体中文",
    visualHeading: "Visual style and composable atoms",
    presetName: "Default preset",
    presetDesc: "Select the default visual preset for Mermaid diagrams.",
    autoSignalDarkName: "Use Signal Dark in dark mode",
    autoSignalDarkDesc:
      "Automatically switch diagrams to Signal Dark whenever Obsidian is in dark mode (per-diagram overrides still take precedence).",
    mixAtomsName: "Mix style atoms manually",
    mixAtomsDesc:
      "Override individual palette, geometry, canvas, typography, or motion atoms on top of the active preset.",
    fromPreset: "From preset",
    paletteAtom: "Palette atom",
    geometryAtom: "Geometry atom",
    canvasAtom: "Canvas pattern atom",
    typographyAtom: "Typography atom",
    motionAtom: "Motion atom",
    customPresetsName: "Custom presets JSON",
    customPresetsDesc: "Array of ThemePreset objects (supports extends, atom IDs, and token overrides).",
    customJsonError: (error) => `JSON error: ${error}`,
    customJsonLoaded: (count) => `Loaded ${count} custom preset(s).`,
    viewportHeading: "Breakout viewport and sizing",
    breakoutName: "Break out of readable line width",
    breakoutDesc: "Expand wide diagrams centered beyond the text column up to max width.",
    maxWidthName: "Max diagram width (px)",
    maxWidthDesc: "Maximum breakout width in pixels (default 1120).",
    maxWidthError: "Must be at least 400 px.",
    minHeightName: "Minimum diagram height (px)",
    minHeightDesc:
      "Prevents wide horizontal diagrams from shrinking into unreadable thin strips (default 240).",
    minHeightError: "Must be at least 100 px.",
    minScaleName: "Minimum initial scale",
    minScaleDesc: "Floor scale ratio (e.g. 0.75 = 75%) before enabling horizontal drag-to-pan.",
    minScaleError: "Must be between 0.25 and 1.5.",
    wheelZoomName: "Enable mouse wheel zoom by default",
    wheelZoomDesc:
      "When off, hold Ctrl/Cmd + wheel or click the toolbar wheel zoom button so normal page scrolling is preserved.",
    motionHeading: "Motion and interactions",
    motionName: "Enable flowing edge animation",
    motionDesc: "Animate dashed flow lines across edges.",
    focusCenterName: "Focus center mode (global)",
    focusCenterDesc: "Automatically center the selected node or subgraph whenever selecting or switching elements.",
    hoverHighlightName: "Hover relation preview",
    hoverHighlightDesc:
      "Preview connected edges and neighbor nodes when hovering a node or edge (without dimming the diagram).",
    capabilitiesHeading: "Capabilities",
    plugins: {
      theme: {
        name: "Visual themes",
        description: "Applies composable palette, geometry, canvas pattern, and typography atoms."
      },
      motion: {
        name: "Flowing edge motion",
        description: "Toggle flowing dashed animation along diagram edges."
      },
      viewport: {
        name: "Breakout viewport and pan/zoom",
        description:
          "Breaks wide diagrams out of narrow text columns with minimum height protection, pan/zoom, and fullscreen."
      },
      interaction: {
        name: "Element interactions",
        description:
          "Click nodes or subgraphs to highlight related elements, hover edges for quick previews, and copy/edit in context."
      },
      "inline-edit": {
        name: "Inline text editing",
        description:
          "Double-click flowchart nodes, subgraph titles, or edge labels to edit and write back to Markdown."
      }
    }
  }
};

const ZH_MESSAGES: UiMessages = {
  commands: {
    toggleMotion: "切换连线流动动画",
    toggleFocusCenter: "切换居中聚焦模式",
    cyclePreset: "切换视觉预设主题"
  },
  notices: {
    motionState: (enabled) => `X-Mermaid：连线流动动画已${enabled ? "开启" : "关闭"}`,
    focusCenterState: (enabled) => `X-Mermaid：居中聚焦模式已${enabled ? "开启" : "关闭"}`,
    presetChanged: (name) => `X-Mermaid：已切换主题「${name}」`
  },
  toolbar: {
    switchPreset: "切换主题",
    flowOn: "连线流动：开",
    flowOff: "连线流动：关",
    focusCenterOn: "居中聚焦：开",
    focusCenterOff: "居中聚焦：关",
    zoomOut: "缩小",
    resetZoom: "重置缩放",
    zoomIn: "放大",
    fitDiagram: "适配画布",
    wheelZoomOn: "滚轮缩放：开",
    wheelZoomOff: "滚轮缩放：关",
    fullscreen: "全屏"
  },
  fullscreen: {
    fallbackTitle: "预览",
    closeTitle: "退出全屏 (Esc)",
    closeAria: "退出全屏",
    zoomOutTitle: "缩小 (-)",
    zoomInTitle: "放大 (+)",
    reset100Title: "重置 100% (0)",
    fitTitle: "适配画布 (F)",
    hint: "点选追踪 · 滚轮缩放 · 拖拽平移 · 双击适配 · Esc 退出",
    meta: (nodes, edges) => `${nodes} 节点 · ${edges} 连线`
  },
  selectionBar: {
    fallbackAria: "元素操作",
    editNode: "编辑",
    editCluster: "编辑标题",
    copy: "复制",
    copied: "已复制",
    clearSelectionTitle: "取消选中 (Esc)",
    clearSelectionAria: "取消选中",
    clusterBadge: (members, crossEdges) => `${members}节点 · ${crossEdges}跨组`
  },
  inlineEdit: {
    cannotWriteBack: "当前视图无法回写源码",
    unsupportedType: (diagramType) => `暂不支持行内编辑 "${diagramType}" 图表`,
    cannotLocateNode: "无法定位节点",
    cannotEditCluster: "无法编辑该分组标题",
    cannotEditEdgeLabel: "无法编辑该连线标签",
    writeBackFailed: "写回笔记失败",
    pillNode: "节点",
    pillCluster: "分组",
    pillEdge: "连线",
    edgeLabelTitle: "标签文案",
    hint: "Enter 保存 · Shift+Enter 换行",
    cancel: "取消",
    save: "保存"
  },
  settings: {
    generalHeading: "通用",
    languageName: "界面语言",
    languageDesc: "选择 X-Mermaid 工具栏、提示和设置界面的显示语言。",
    languageAuto: "自动（跟随 Obsidian）",
    languageEn: "English",
    languageZh: "简体中文",
    visualHeading: "视觉风格与可组合原子",
    presetName: "默认预设主题",
    presetDesc: "选择 Mermaid 图表默认应用的视觉预设风格。",
    autoSignalDarkName: "暗色模式自动切换 Signal Dark",
    autoSignalDarkDesc:
      "当 Obsidian 处于暗色主题时，自动将图表切换为 Signal Dark（单图手动切换仍优先）。",
    mixAtomsName: "手动组合风格原子",
    mixAtomsDesc: "在当前预设基础上，单独覆盖配色、几何形态、画布底纹、字体或动效原子。",
    fromPreset: "跟随预设",
    paletteAtom: "配色原子",
    geometryAtom: "几何原子",
    canvasAtom: "画布底纹原子",
    typographyAtom: "字体排版原子",
    motionAtom: "流动动效原子",
    customPresetsName: "自定义预设 JSON",
    customPresetsDesc: "ThemePreset 对象数组（支持 extends 继承、原子 ID 及 token 覆盖）。",
    customJsonError: (error) => `JSON 格式错误：${error}`,
    customJsonLoaded: (count) => `已加载 ${count} 个自定义主题。`,
    viewportHeading: "破栏视口与尺寸",
    breakoutName: "突破正文行宽限制",
    breakoutDesc: "将较宽图表居中突破正文栏宽度限制，最高扩展至最大宽度。",
    maxWidthName: "图表最大宽度 (px)",
    maxWidthDesc: "破栏视图的最大宽度像素值（默认 1120）。",
    maxWidthError: "不能小于 400 像素。",
    minHeightName: "图表最小高度 (px)",
    minHeightDesc: "防止横向宽图缩放成过扁的细条影响阅读（默认 240）。",
    minHeightError: "不能小于 100 像素。",
    minScaleName: "最小初始缩放比例",
    minScaleDesc: "初始缩放保底比例（例如 0.75 = 75%），超出后自动允许水平拖拽平移。",
    minScaleError: "须在 0.25 到 1.5 之间。",
    wheelZoomName: "默认开启滚轮缩放",
    wheelZoomDesc: "关闭时需按住 Ctrl/Cmd + 滚轮，或点击工具栏滚轮开关，避免影响页面正常滚动。",
    motionHeading: "动效与交互",
    motionName: "开启连线流动动画",
    motionDesc: "在连接线上展示流动虚线动画。",
    focusCenterName: "居中聚焦模式（全局）",
    focusCenterDesc: "点击或切换节点、分组时自动将其平滑居中。",
    hoverHighlightName: "悬停关联预览",
    hoverHighlightDesc: "鼠标悬停节点或连线时轻量化预览其关联边和相邻节点（不压暗全图）。",
    capabilitiesHeading: "功能模块",
    plugins: {
      theme: {
        name: "视觉主题",
        description: "应用可组合的配色、几何圆角、画布底纹与字体排版原子。"
      },
      motion: {
        name: "连线流动动画",
        description: "一键切换连接线上的流动虚线动效。"
      },
      viewport: {
        name: "破栏视口与缩放",
        description: "支持居中突破正文栏宽、最小高度保护、拖拽平移、缩放与全屏预览。"
      },
      interaction: {
        name: "元素交互与聚焦",
        description: "点选节点或分组高亮关联拓扑，悬停预览相邻关系，支持快捷复制与居中聚焦。"
      },
      "inline-edit": {
        name: "双击行内改字",
        description: "双击流程图节点、分组标题或连线标签直接编辑并安全写回 Markdown 源码。"
      }
    }
  }
};

export function getMessages(setting: UiLanguageSetting = "auto"): UiMessages {
  return resolveLocale(setting) === "zh" ? ZH_MESSAGES : EN_MESSAGES;
}
