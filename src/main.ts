import { getLanguage, moment, Notice, Plugin, requireApiVersion } from "obsidian";
import { NativeMermaidAdapter } from "./adapters/native-mermaid.ts";
import { HostManager } from "./core/host-manager.ts";
import { DiagramPipeline } from "./core/pipeline.ts";
import type { DiagramPlugin, UiLanguageSetting, XMermaidSettings } from "./core/types.ts";
import { getMessages, setHostLocaleDetector } from "./i18n/index.ts";
import { createDefaultPlugins } from "./plugins/registry.ts";
import { XMermaidSettingTab, type SettingsHostPlugin } from "./settings/settings-tab.ts";
import { DEFAULT_SETTINGS } from "./settings/types.ts";
import { parseCustomPresetsJson, StyleRegistry } from "./styles/composer.ts";

function sanitizeUiLanguage(raw: unknown): UiLanguageSetting {
  return raw === "en" || raw === "zh" || raw === "auto" ? raw : "auto";
}

export default class XMermaidRenderPlugin extends Plugin implements SettingsHostPlugin {
  settings: XMermaidSettings = { ...DEFAULT_SETTINGS };
  readonly styleRegistry = new StyleRegistry();

  private pipeline!: DiagramPipeline;
  private hostManager!: HostManager;

  async onload(): Promise<void> {
    await this.loadSettings();

    setHostLocaleDetector(() => {
      if (requireApiVersion("1.8.7")) {
        return getLanguage();
      }
      return moment.locale() || navigator.language;
    });

    const parsedCustom = parseCustomPresetsJson(this.settings.customPresetsJson);
    if (!parsedCustom.error) {
      this.styleRegistry.setCustomPresets(parsedCustom.presets);
    }

    const adapter = new NativeMermaidAdapter();
    const plugins = createDefaultPlugins(this.app, this.styleRegistry);
    this.pipeline = new DiagramPipeline(plugins);
    this.hostManager = new HostManager(
      this,
      adapter,
      this.pipeline,
      () => this.settings,
      (key, value, options) => this.updateGlobalSetting(key, value, options)
    );
    this.hostManager.register();

    this.addSettingTab(new XMermaidSettingTab(this.app, this));

    const initialMessages = getMessages(this.settings.uiLanguage);

    this.addCommand({
      id: "toggle-flowing-motion",
      name: initialMessages.commands.toggleMotion,
      callback: async () => {
        const nextEnabled = !this.settings.motionEnabled;
        this.settings.motionEnabled = nextEnabled;
        this.settings.motionMode = nextEnabled ? "all" : "off";
        await this.saveSettings();
        this.broadcastSettingsChange();
        new Notice(getMessages(this.settings.uiLanguage).notices.motionState(nextEnabled));
      }
    });

    this.addCommand({
      id: "toggle-focus-center-mode",
      name: initialMessages.commands.toggleFocusCenter,
      callback: async () => {
        const nextEnabled = !this.settings.focusCenterMode;
        this.settings.focusCenterMode = nextEnabled;
        await this.saveSettings();
        this.broadcastSettingsChange();
        new Notice(getMessages(this.settings.uiLanguage).notices.focusCenterState(nextEnabled));
      }
    });

    this.addCommand({
      id: "cycle-visual-preset",
      name: initialMessages.commands.cyclePreset,
      callback: async () => {
        const presets = this.styleRegistry.listPresets();
        if (presets.length === 0) return;
        const currentIdx = presets.findIndex((p) => p.id === this.settings.presetId);
        const nextPreset = presets[(currentIdx + 1) % presets.length];
        this.settings.presetId = nextPreset.id;
        await this.saveSettings();
        this.refreshAllDiagrams();
        new Notice(getMessages(this.settings.uiLanguage).notices.presetChanged(nextPreset.name));
      }
    });
  }

  onunload(): void {
    this.hostManager?.destroyAll();
  }

  listDiagramPlugins(): DiagramPlugin[] {
    return this.pipeline.listPlugins();
  }

  refreshAllDiagrams(): void {
    this.hostManager?.refreshAll();
  }

  broadcastSettingsChange(): void {
    this.hostManager?.broadcastSettingsChange();
  }

  updateGlobalSetting<K extends keyof XMermaidSettings>(
    key: K,
    value: XMermaidSettings[K],
    options?: { refresh?: boolean }
  ): void {
    this.settings[key] = value;
    void this.saveSettings();
    if (options?.refresh) {
      this.refreshAllDiagrams();
    } else {
      this.broadcastSettingsChange();
    }
  }

  async loadSettings(): Promise<void> {
    const loaded = (await this.loadData()) as Partial<XMermaidSettings> | null;
    const derivedMotionEnabled =
      loaded?.motionMode === "off" || loaded?.motionEnabled === false ? false : true;
    this.settings = {
      ...DEFAULT_SETTINGS,
      ...(loaded ?? {}),
      uiLanguage: sanitizeUiLanguage(loaded?.uiLanguage),
      autoSignalDarkInDarkMode:
        typeof loaded?.autoSignalDarkInDarkMode === "boolean"
          ? loaded.autoSignalDarkInDarkMode
          : DEFAULT_SETTINGS.autoSignalDarkInDarkMode,
      motionEnabled: derivedMotionEnabled,
      motionMode: derivedMotionEnabled ? "all" : "off",
      focusCenterMode: Boolean(loaded?.focusCenterMode),
      atomOverrides: {
        ...(loaded?.atomOverrides ?? {})
      },
      enabledPlugins: {
        ...DEFAULT_SETTINGS.enabledPlugins,
        ...(loaded?.enabledPlugins ?? {})
      }
    };
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }
}
