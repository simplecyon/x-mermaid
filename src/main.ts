import { Notice, Plugin } from "obsidian";
import { NativeMermaidAdapter } from "./adapters/native-mermaid.ts";
import { HostManager } from "./core/host-manager.ts";
import { DiagramPipeline } from "./core/pipeline.ts";
import type { DiagramPlugin, XMermaidSettings } from "./core/types.ts";
import { createDefaultPlugins } from "./plugins/registry.ts";
import { XMermaidSettingTab, type SettingsHostPlugin } from "./settings/settings-tab.ts";
import { DEFAULT_SETTINGS } from "./settings/types.ts";
import { parseCustomPresetsJson, StyleRegistry } from "./styles/composer.ts";

export default class XMermaidRenderPlugin extends Plugin implements SettingsHostPlugin {
  settings: XMermaidSettings = { ...DEFAULT_SETTINGS };
  readonly styleRegistry = new StyleRegistry();

  private pipeline!: DiagramPipeline;
  private hostManager!: HostManager;

  async onload(): Promise<void> {
    await this.loadSettings();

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

    this.addCommand({
      id: "toggle-flowing-motion",
      name: "Toggle flowing edge animation",
      callback: async () => {
        const nextEnabled = !this.settings.motionEnabled;
        this.settings.motionEnabled = nextEnabled;
        this.settings.motionMode = nextEnabled ? "all" : "off";
        await this.saveSettings();
        this.broadcastSettingsChange();
        new Notice(`x-mermaid: Flow animation ${nextEnabled ? "on" : "off"}`);
      }
    });

    this.addCommand({
      id: "toggle-focus-center-mode",
      name: "Toggle focus center mode",
      callback: async () => {
        const nextEnabled = !this.settings.focusCenterMode;
        this.settings.focusCenterMode = nextEnabled;
        await this.saveSettings();
        this.broadcastSettingsChange();
        new Notice(`x-mermaid: Focus center mode ${nextEnabled ? "on" : "off"}`);
      }
    });

    this.addCommand({
      id: "cycle-visual-preset",
      name: "Cycle visual style preset",
      callback: async () => {
        const presets = this.styleRegistry.listPresets();
        if (presets.length === 0) return;
        const currentIdx = presets.findIndex((p) => p.id === this.settings.presetId);
        const nextPreset = presets[(currentIdx + 1) % presets.length];
        this.settings.presetId = nextPreset.id;
        await this.saveSettings();
        this.refreshAllDiagrams();
        new Notice(`x-mermaid: Preset "${nextPreset.name}"`);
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
