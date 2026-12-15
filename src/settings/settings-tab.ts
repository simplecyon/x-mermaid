import {
  PluginSettingTab,
  requireApiVersion,
  Setting,
  type App,
  type SettingDefinitionItem,
  type SettingGroupItem
} from "obsidian";
import type { DiagramPlugin, UiLanguageSetting, XMermaidSettings } from "../core/types.ts";
import { getMessages } from "../i18n/index.ts";
import { parseCustomPresetsJson, type StyleRegistry } from "../styles/composer.ts";
import { DEFAULT_SETTINGS } from "./types.ts";

export interface SettingsHostPlugin {
  settings: XMermaidSettings;
  styleRegistry: StyleRegistry;
  listDiagramPlugins(): DiagramPlugin[];
  saveSettings(): Promise<void>;
  refreshAllDiagrams(): void;
  broadcastSettingsChange(): void;
}

type AtomKey = keyof XMermaidSettings["atomOverrides"];

function buildAtomOptions(
  entries: Array<{ id: string; name: string }>,
  fromPresetLabel: string
): Record<string, string> {
  const options: Record<string, string> = { "": fromPresetLabel };
  for (const entry of entries) {
    options[entry.id] = entry.name;
  }
  return options;
}

function normalizeUiLanguage(value: unknown): UiLanguageSetting {
  return value === "en" || value === "zh" || value === "auto" ? value : "auto";
}

export class XMermaidSettingTab extends PluginSettingTab {
  private readonly host: SettingsHostPlugin;

  constructor(app: App, plugin: SettingsHostPlugin & import("obsidian").Plugin) {
    super(app, plugin);
    this.host = plugin;
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    const t = getMessages(this.host.settings.uiLanguage).settings;

    const presetOptions: Record<string, string> = {};
    for (const preset of this.host.styleRegistry.listPresets()) {
      presetOptions[preset.id] = preset.name;
    }

    const atomVisible = (): boolean => this.host.settings.enableAtomOverrides;

    const capabilityItems: SettingGroupItem[] = this.host.listDiagramPlugins().map((plugin) => {
      const localized = t.plugins[plugin.id];
      return {
        id: `plugin.${plugin.id}`,
        name: localized?.name ?? plugin.name,
        desc: localized?.description ?? plugin.description,
        control: {
          type: "toggle",
          key: `plugin.${plugin.id}`,
          defaultValue: true
        }
      };
    });

    return [
      {
        type: "group",
        id: "general",
        heading: t.generalHeading,
        items: [
          {
            name: t.languageName,
            desc: t.languageDesc,
            control: {
              type: "dropdown",
              key: "uiLanguage",
              options: {
                auto: t.languageAuto,
                en: t.languageEn,
                zh: t.languageZh
              },
              defaultValue: DEFAULT_SETTINGS.uiLanguage
            }
          }
        ]
      },
      {
        type: "group",
        id: "visual-style",
        heading: t.visualHeading,
        items: [
          {
            name: t.presetName,
            desc: t.presetDesc,
            control: {
              type: "dropdown",
              key: "presetId",
              options: presetOptions,
              defaultValue: DEFAULT_SETTINGS.presetId
            }
          },
          {
            name: t.autoSignalDarkName,
            desc: t.autoSignalDarkDesc,
            control: {
              type: "toggle",
              key: "autoSignalDarkInDarkMode",
              defaultValue: DEFAULT_SETTINGS.autoSignalDarkInDarkMode
            }
          },
          {
            name: t.mixAtomsName,
            desc: t.mixAtomsDesc,
            control: {
              type: "toggle",
              key: "enableAtomOverrides",
              defaultValue: DEFAULT_SETTINGS.enableAtomOverrides
            }
          },
          {
            name: t.paletteAtom,
            visible: atomVisible,
            control: {
              type: "dropdown",
              key: "atom.palette",
              options: buildAtomOptions(this.host.styleRegistry.listPalettes(), t.fromPreset),
              defaultValue: ""
            }
          },
          {
            name: t.geometryAtom,
            visible: atomVisible,
            control: {
              type: "dropdown",
              key: "atom.geometry",
              options: buildAtomOptions(this.host.styleRegistry.listGeometries(), t.fromPreset),
              defaultValue: ""
            }
          },
          {
            name: t.canvasAtom,
            visible: atomVisible,
            control: {
              type: "dropdown",
              key: "atom.canvas",
              options: buildAtomOptions(this.host.styleRegistry.listCanvases(), t.fromPreset),
              defaultValue: ""
            }
          },
          {
            name: t.typographyAtom,
            visible: atomVisible,
            control: {
              type: "dropdown",
              key: "atom.typography",
              options: buildAtomOptions(this.host.styleRegistry.listTypographies(), t.fromPreset),
              defaultValue: ""
            }
          },
          {
            name: t.motionAtom,
            visible: atomVisible,
            control: {
              type: "dropdown",
              key: "atom.motion",
              options: buildAtomOptions(this.host.styleRegistry.listMotions(), t.fromPreset),
              defaultValue: ""
            }
          },
          {
            name: t.customPresetsName,
            desc: t.customPresetsDesc,
            control: {
              type: "textarea",
              key: "customPresetsJson",
              rows: 5,
              placeholder: '[{"id":"my-warm","name":"My Warm","extends":"editorial-warm","canvas":"subtle-dots"}]',
              defaultValue: DEFAULT_SETTINGS.customPresetsJson,
              validate: (value) => parseCustomPresetsJson(value).error
            }
          }
        ]
      },
      {
        type: "group",
        id: "viewport-sizing",
        heading: t.viewportHeading,
        items: [
          {
            name: t.breakoutName,
            desc: t.breakoutDesc,
            control: {
              type: "toggle",
              key: "breakoutEnabled",
              defaultValue: DEFAULT_SETTINGS.breakoutEnabled
            }
          },
          {
            name: t.maxWidthName,
            desc: t.maxWidthDesc,
            control: {
              type: "number",
              key: "maxWidthPx",
              min: 400,
              step: 10,
              defaultValue: DEFAULT_SETTINGS.maxWidthPx,
              validate: (value) =>
                Number.isFinite(value) && value >= 400 ? undefined : t.maxWidthError
            }
          },
          {
            name: t.minHeightName,
            desc: t.minHeightDesc,
            control: {
              type: "number",
              key: "minHeightPx",
              min: 100,
              step: 10,
              defaultValue: DEFAULT_SETTINGS.minHeightPx,
              validate: (value) =>
                Number.isFinite(value) && value >= 100 ? undefined : t.minHeightError
            }
          },
          {
            name: t.minScaleName,
            desc: t.minScaleDesc,
            control: {
              type: "number",
              key: "minScale",
              min: 0.25,
              max: 1.5,
              step: 0.05,
              defaultValue: DEFAULT_SETTINGS.minScale,
              validate: (value) =>
                Number.isFinite(value) && value >= 0.25 && value <= 1.5
                  ? undefined
                  : t.minScaleError
            }
          },
          {
            name: t.wheelZoomName,
            desc: t.wheelZoomDesc,
            control: {
              type: "toggle",
              key: "wheelZoomByDefault",
              defaultValue: DEFAULT_SETTINGS.wheelZoomByDefault
            }
          }
        ]
      },
      {
        type: "group",
        id: "motion-interactions",
        heading: t.motionHeading,
        items: [
          {
            name: t.motionName,
            desc: t.motionDesc,
            control: {
              type: "toggle",
              key: "motionEnabled",
              defaultValue: DEFAULT_SETTINGS.motionEnabled
            }
          },
          {
            name: t.focusCenterName,
            desc: t.focusCenterDesc,
            control: {
              type: "toggle",
              key: "focusCenterMode",
              defaultValue: DEFAULT_SETTINGS.focusCenterMode
            }
          },
          {
            name: t.hoverHighlightName,
            desc: t.hoverHighlightDesc,
            control: {
              type: "toggle",
              key: "hoverHighlight",
              defaultValue: DEFAULT_SETTINGS.hoverHighlight
            }
          }
        ]
      },
      {
        type: "group",
        id: "capabilities",
        heading: t.capabilitiesHeading,
        items: capabilityItems
      }
    ];
  }

  getControlValue(key: string): unknown {
    const s = this.host.settings;
    if (key.startsWith("atom.")) {
      const atomKey = key.slice(5) as AtomKey;
      return s.atomOverrides[atomKey] ?? "";
    }
    if (key.startsWith("plugin.")) {
      const pluginId = key.slice(7);
      return s.enabledPlugins[pluginId] !== false;
    }
    switch (key) {
      case "uiLanguage":
        return s.uiLanguage;
      case "presetId":
        return s.presetId;
      case "autoSignalDarkInDarkMode":
        return s.autoSignalDarkInDarkMode;
      case "enableAtomOverrides":
        return s.enableAtomOverrides;
      case "customPresetsJson":
        return s.customPresetsJson;
      case "breakoutEnabled":
        return s.breakoutEnabled;
      case "maxWidthPx":
        return s.maxWidthPx;
      case "minHeightPx":
        return s.minHeightPx;
      case "minScale":
        return s.minScale;
      case "wheelZoomByDefault":
        return s.wheelZoomByDefault;
      case "motionEnabled":
        return s.motionEnabled;
      case "focusCenterMode":
        return s.focusCenterMode;
      case "hoverHighlight":
        return s.hoverHighlight;
      default:
        return undefined;
    }
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
    const s = this.host.settings;
    if (key.startsWith("atom.")) {
      const atomKey = key.slice(5) as AtomKey;
      const strVal = typeof value === "string" ? value : "";
      s.atomOverrides[atomKey] = strVal || undefined;
      await this.host.saveSettings();
      this.host.refreshAllDiagrams();
      return;
    }
    if (key.startsWith("plugin.")) {
      const pluginId = key.slice(7);
      s.enabledPlugins[pluginId] = Boolean(value);
      await this.host.saveSettings();
      this.host.refreshAllDiagrams();
      return;
    }

    switch (key) {
      case "uiLanguage":
        s.uiLanguage = normalizeUiLanguage(value);
        await this.host.saveSettings();
        this.host.refreshAllDiagrams();
        if (requireApiVersion("1.13.0")) {
          this.update();
        }
        break;
      case "presetId":
        if (typeof value === "string") {
          s.presetId = value;
          await this.host.saveSettings();
          this.host.refreshAllDiagrams();
        }
        break;
      case "autoSignalDarkInDarkMode":
        s.autoSignalDarkInDarkMode = Boolean(value);
        await this.host.saveSettings();
        this.host.refreshAllDiagrams();
        break;
      case "enableAtomOverrides":
        s.enableAtomOverrides = Boolean(value);
        await this.host.saveSettings();
        this.host.refreshAllDiagrams();
        if (requireApiVersion("1.13.0")) {
          this.update();
        }
        break;
      case "customPresetsJson":
        if (typeof value === "string") {
          s.customPresetsJson = value;
          const parsed = parseCustomPresetsJson(value);
          if (!parsed.error) {
            this.host.styleRegistry.setCustomPresets(parsed.presets);
            await this.host.saveSettings();
            this.host.refreshAllDiagrams();
          } else {
            await this.host.saveSettings();
          }
        }
        break;
      case "breakoutEnabled":
        s.breakoutEnabled = Boolean(value);
        await this.host.saveSettings();
        this.host.refreshAllDiagrams();
        break;
      case "maxWidthPx": {
        const num = typeof value === "number" ? value : Number.parseInt(String(value), 10);
        if (Number.isFinite(num) && num >= 400) {
          s.maxWidthPx = Math.round(num);
          await this.host.saveSettings();
          this.host.refreshAllDiagrams();
        }
        break;
      }
      case "minHeightPx": {
        const num = typeof value === "number" ? value : Number.parseInt(String(value), 10);
        if (Number.isFinite(num) && num >= 100) {
          s.minHeightPx = Math.round(num);
          await this.host.saveSettings();
          this.host.refreshAllDiagrams();
        }
        break;
      }
      case "minScale": {
        const num = typeof value === "number" ? value : Number.parseFloat(String(value));
        if (Number.isFinite(num) && num >= 0.25 && num <= 1.5) {
          s.minScale = num;
          await this.host.saveSettings();
          this.host.refreshAllDiagrams();
        }
        break;
      }
      case "wheelZoomByDefault":
        s.wheelZoomByDefault = Boolean(value);
        await this.host.saveSettings();
        this.host.refreshAllDiagrams();
        break;
      case "motionEnabled": {
        const enabled = Boolean(value);
        s.motionEnabled = enabled;
        s.motionMode = enabled ? "all" : "off";
        await this.host.saveSettings();
        this.host.broadcastSettingsChange();
        break;
      }
      case "focusCenterMode":
        s.focusCenterMode = Boolean(value);
        await this.host.saveSettings();
        this.host.broadcastSettingsChange();
        break;
      case "hoverHighlight":
        s.hoverHighlight = Boolean(value);
        await this.host.saveSettings();
        this.host.refreshAllDiagrams();
        break;
    }
  }

  // Fallback for Obsidian versions older than 1.13.0
  display(): void {
    this.renderLegacySettings();
  }

  private renderLegacySettings(): void {
    const { containerEl } = this;
    containerEl.empty();

    this.renderGeneralSection(containerEl);
    this.renderStyleSection(containerEl);
    this.renderViewportSection(containerEl);
    this.renderMotionSection(containerEl);
    this.renderPluginsSection(containerEl);
  }

  private renderGeneralSection(containerEl: HTMLElement): void {
    const t = getMessages(this.host.settings.uiLanguage).settings;
    new Setting(containerEl).setName(t.generalHeading).setHeading();

    new Setting(containerEl)
      .setName(t.languageName)
      .setDesc(t.languageDesc)
      .addDropdown((dropdown) => {
        dropdown.addOption("auto", t.languageAuto);
        dropdown.addOption("en", t.languageEn);
        dropdown.addOption("zh", t.languageZh);
        dropdown.setValue(this.host.settings.uiLanguage);
        dropdown.onChange(async (value) => {
          this.host.settings.uiLanguage = normalizeUiLanguage(value);
          await this.host.saveSettings();
          this.host.refreshAllDiagrams();
          this.renderLegacySettings();
        });
      });
  }

  private renderStyleSection(containerEl: HTMLElement): void {
    const t = getMessages(this.host.settings.uiLanguage).settings;
    new Setting(containerEl).setName(t.visualHeading).setHeading();

    new Setting(containerEl)
      .setName(t.presetName)
      .setDesc(t.presetDesc)
      .addDropdown((dropdown) => {
        for (const preset of this.host.styleRegistry.listPresets()) {
          dropdown.addOption(preset.id, preset.name);
        }
        dropdown.setValue(this.host.settings.presetId);
        dropdown.onChange(async (value) => {
          this.host.settings.presetId = value;
          await this.host.saveSettings();
          this.host.refreshAllDiagrams();
        });
      });

    new Setting(containerEl)
      .setName(t.autoSignalDarkName)
      .setDesc(t.autoSignalDarkDesc)
      .addToggle((toggle) => {
        toggle.setValue(this.host.settings.autoSignalDarkInDarkMode);
        toggle.onChange(async (value) => {
          this.host.settings.autoSignalDarkInDarkMode = value;
          await this.host.saveSettings();
          this.host.refreshAllDiagrams();
        });
      });

    new Setting(containerEl)
      .setName(t.mixAtomsName)
      .setDesc(t.mixAtomsDesc)
      .addToggle((toggle) => {
        toggle.setValue(this.host.settings.enableAtomOverrides);
        toggle.onChange(async (value) => {
          this.host.settings.enableAtomOverrides = value;
          await this.host.saveSettings();
          this.host.refreshAllDiagrams();
          this.renderLegacySettings();
        });
      });

    if (this.host.settings.enableAtomOverrides) {
      this.addAtomDropdown(
        containerEl,
        t.paletteAtom,
        t.fromPreset,
        this.host.styleRegistry.listPalettes().map((a) => [a.id, a.name]),
        this.host.settings.atomOverrides.palette,
        (value) => {
          this.host.settings.atomOverrides.palette = value || undefined;
        }
      );
      this.addAtomDropdown(
        containerEl,
        t.geometryAtom,
        t.fromPreset,
        this.host.styleRegistry.listGeometries().map((a) => [a.id, a.name]),
        this.host.settings.atomOverrides.geometry,
        (value) => {
          this.host.settings.atomOverrides.geometry = value || undefined;
        }
      );
      this.addAtomDropdown(
        containerEl,
        t.canvasAtom,
        t.fromPreset,
        this.host.styleRegistry.listCanvases().map((a) => [a.id, a.name]),
        this.host.settings.atomOverrides.canvas,
        (value) => {
          this.host.settings.atomOverrides.canvas = value || undefined;
        }
      );
      this.addAtomDropdown(
        containerEl,
        t.typographyAtom,
        t.fromPreset,
        this.host.styleRegistry.listTypographies().map((a) => [a.id, a.name]),
        this.host.settings.atomOverrides.typography,
        (value) => {
          this.host.settings.atomOverrides.typography = value || undefined;
        }
      );
      this.addAtomDropdown(
        containerEl,
        t.motionAtom,
        t.fromPreset,
        this.host.styleRegistry.listMotions().map((a) => [a.id, a.name]),
        this.host.settings.atomOverrides.motion,
        (value) => {
          this.host.settings.atomOverrides.motion = value || undefined;
        }
      );
    }

    const customStatusEl = containerEl.createDiv({ cls: "xmr-setting-status" });
    const updateStatusText = (raw: string): void => {
      const result = parseCustomPresetsJson(raw);
      if (result.error) {
        customStatusEl.textContent = t.customJsonError(result.error);
        customStatusEl.classList.add("is-error");
      } else {
        customStatusEl.textContent = t.customJsonLoaded(result.presets.length);
        customStatusEl.classList.remove("is-error");
      }
    };
    updateStatusText(this.host.settings.customPresetsJson);

    new Setting(containerEl)
      .setName(t.customPresetsName)
      .setDesc(t.customPresetsDesc)
      .addTextArea((text) => {
        text.setPlaceholder('[{"id":"my-warm","name":"My Warm","extends":"editorial-warm","canvas":"subtle-dots"}]');
        text.setValue(this.host.settings.customPresetsJson);
        text.inputEl.rows = 5;
        text.inputEl.addClass("xmr-setting-textarea");
        text.onChange(async (value) => {
          this.host.settings.customPresetsJson = value;
          updateStatusText(value);
          const parsed = parseCustomPresetsJson(value);
          if (!parsed.error) {
            this.host.styleRegistry.setCustomPresets(parsed.presets);
            await this.host.saveSettings();
            this.host.refreshAllDiagrams();
          } else {
            await this.host.saveSettings();
          }
        });
      });
  }

  private renderViewportSection(containerEl: HTMLElement): void {
    const t = getMessages(this.host.settings.uiLanguage).settings;
    new Setting(containerEl).setName(t.viewportHeading).setHeading();

    new Setting(containerEl)
      .setName(t.breakoutName)
      .setDesc(t.breakoutDesc)
      .addToggle((toggle) => {
        toggle.setValue(this.host.settings.breakoutEnabled);
        toggle.onChange(async (value) => {
          this.host.settings.breakoutEnabled = value;
          await this.host.saveSettings();
          this.host.refreshAllDiagrams();
        });
      });

    new Setting(containerEl)
      .setName(t.maxWidthName)
      .setDesc(t.maxWidthDesc)
      .addText((text) => {
        text.setValue(String(this.host.settings.maxWidthPx));
        text.onChange(async (value) => {
          const parsed = Number.parseInt(value, 10);
          if (Number.isFinite(parsed) && parsed >= 400) {
            this.host.settings.maxWidthPx = parsed;
            await this.host.saveSettings();
            this.host.refreshAllDiagrams();
          }
        });
      });

    new Setting(containerEl)
      .setName(t.minHeightName)
      .setDesc(t.minHeightDesc)
      .addText((text) => {
        text.setValue(String(this.host.settings.minHeightPx));
        text.onChange(async (value) => {
          const parsed = Number.parseInt(value, 10);
          if (Number.isFinite(parsed) && parsed >= 100) {
            this.host.settings.minHeightPx = parsed;
            await this.host.saveSettings();
            this.host.refreshAllDiagrams();
          }
        });
      });

    new Setting(containerEl)
      .setName(t.minScaleName)
      .setDesc(t.minScaleDesc)
      .addText((text) => {
        text.setValue(String(this.host.settings.minScale));
        text.onChange(async (value) => {
          const parsed = Number.parseFloat(value);
          if (Number.isFinite(parsed) && parsed >= 0.25 && parsed <= 1.5) {
            this.host.settings.minScale = parsed;
            await this.host.saveSettings();
            this.host.refreshAllDiagrams();
          }
        });
      });

    new Setting(containerEl)
      .setName(t.wheelZoomName)
      .setDesc(t.wheelZoomDesc)
      .addToggle((toggle) => {
        toggle.setValue(this.host.settings.wheelZoomByDefault);
        toggle.onChange(async (value) => {
          this.host.settings.wheelZoomByDefault = value;
          await this.host.saveSettings();
          this.host.refreshAllDiagrams();
        });
      });
  }

  private renderMotionSection(containerEl: HTMLElement): void {
    const t = getMessages(this.host.settings.uiLanguage).settings;
    new Setting(containerEl).setName(t.motionHeading).setHeading();

    new Setting(containerEl)
      .setName(t.motionName)
      .setDesc(t.motionDesc)
      .addToggle((toggle) => {
        toggle.setValue(this.host.settings.motionEnabled);
        toggle.onChange(async (value) => {
          this.host.settings.motionEnabled = value;
          this.host.settings.motionMode = value ? "all" : "off";
          await this.host.saveSettings();
          this.host.broadcastSettingsChange();
        });
      });

    new Setting(containerEl)
      .setName(t.focusCenterName)
      .setDesc(t.focusCenterDesc)
      .addToggle((toggle) => {
        toggle.setValue(this.host.settings.focusCenterMode);
        toggle.onChange(async (value) => {
          this.host.settings.focusCenterMode = value;
          await this.host.saveSettings();
          this.host.broadcastSettingsChange();
        });
      });

    new Setting(containerEl)
      .setName(t.hoverHighlightName)
      .setDesc(t.hoverHighlightDesc)
      .addToggle((toggle) => {
        toggle.setValue(this.host.settings.hoverHighlight);
        toggle.onChange(async (value) => {
          this.host.settings.hoverHighlight = value;
          await this.host.saveSettings();
          this.host.refreshAllDiagrams();
        });
      });
  }

  private renderPluginsSection(containerEl: HTMLElement): void {
    const t = getMessages(this.host.settings.uiLanguage).settings;
    new Setting(containerEl).setName(t.capabilitiesHeading).setHeading();

    for (const plugin of this.host.listDiagramPlugins()) {
      const localized = t.plugins[plugin.id];
      new Setting(containerEl)
        .setName(localized?.name ?? plugin.name)
        .setDesc(localized?.description ?? plugin.description)
        .addToggle((toggle) => {
          toggle.setValue(this.host.settings.enabledPlugins[plugin.id] !== false);
          toggle.onChange(async (value) => {
            this.host.settings.enabledPlugins[plugin.id] = value;
            await this.host.saveSettings();
            this.host.refreshAllDiagrams();
          });
        });
    }
  }

  private addAtomDropdown(
    containerEl: HTMLElement,
    label: string,
    fromPresetLabel: string,
    options: Array<[string, string]>,
    currentValue: string | undefined,
    assign: (value: string) => void
  ): void {
    new Setting(containerEl).setName(label).addDropdown((dropdown) => {
      dropdown.addOption("", fromPresetLabel);
      for (const [id, name] of options) {
        dropdown.addOption(id, name);
      }
      dropdown.setValue(currentValue ?? "");
      dropdown.onChange(async (value) => {
        assign(value);
        await this.host.saveSettings();
        this.host.refreshAllDiagrams();
      });
    });
  }
}
