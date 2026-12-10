import { PluginSettingTab, Setting, type App, type SettingDefinitionItem, type SettingGroupItem } from "obsidian";
import type { DiagramPlugin, XMermaidSettings } from "../core/types.ts";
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

function buildAtomOptions(entries: Array<{ id: string; name: string }>): Record<string, string> {
  const options: Record<string, string> = { "": "From preset" };
  for (const entry of entries) {
    options[entry.id] = entry.name;
  }
  return options;
}

export class XMermaidSettingTab extends PluginSettingTab {
  private readonly host: SettingsHostPlugin;

  constructor(app: App, plugin: SettingsHostPlugin & import("obsidian").Plugin) {
    super(app, plugin);
    this.host = plugin;
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    const presetOptions: Record<string, string> = {};
    for (const preset of this.host.styleRegistry.listPresets()) {
      presetOptions[preset.id] = preset.name;
    }

    const atomVisible = (): boolean => this.host.settings.enableAtomOverrides;

    const capabilityItems: SettingGroupItem[] = this.host.listDiagramPlugins().map((plugin) => ({
      id: `plugin.${plugin.id}`,
      name: plugin.name,
      desc: plugin.description,
      control: {
        type: "toggle",
        key: `plugin.${plugin.id}`,
        defaultValue: true
      }
    }));

    return [
      {
        type: "group",
        id: "visual-style",
        heading: "Visual style and composable atoms",
        items: [
          {
            name: "Default preset",
            desc: "Select the default visual preset for Mermaid diagrams.",
            control: {
              type: "dropdown",
              key: "presetId",
              options: presetOptions,
              defaultValue: DEFAULT_SETTINGS.presetId
            }
          },
          {
            name: "Mix style atoms manually",
            desc: "Override individual palette, geometry, canvas, typography, or motion atoms on top of the active preset.",
            control: {
              type: "toggle",
              key: "enableAtomOverrides",
              defaultValue: DEFAULT_SETTINGS.enableAtomOverrides
            }
          },
          {
            name: "Palette atom",
            visible: atomVisible,
            control: {
              type: "dropdown",
              key: "atom.palette",
              options: buildAtomOptions(this.host.styleRegistry.listPalettes()),
              defaultValue: ""
            }
          },
          {
            name: "Geometry atom",
            visible: atomVisible,
            control: {
              type: "dropdown",
              key: "atom.geometry",
              options: buildAtomOptions(this.host.styleRegistry.listGeometries()),
              defaultValue: ""
            }
          },
          {
            name: "Canvas pattern atom",
            visible: atomVisible,
            control: {
              type: "dropdown",
              key: "atom.canvas",
              options: buildAtomOptions(this.host.styleRegistry.listCanvases()),
              defaultValue: ""
            }
          },
          {
            name: "Typography atom",
            visible: atomVisible,
            control: {
              type: "dropdown",
              key: "atom.typography",
              options: buildAtomOptions(this.host.styleRegistry.listTypographies()),
              defaultValue: ""
            }
          },
          {
            name: "Motion atom",
            visible: atomVisible,
            control: {
              type: "dropdown",
              key: "atom.motion",
              options: buildAtomOptions(this.host.styleRegistry.listMotions()),
              defaultValue: ""
            }
          },
          {
            name: "Custom presets JSON",
            desc: "Array of ThemePreset objects (supports extends, atom IDs, and token overrides).",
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
        heading: "Breakout viewport and sizing",
        items: [
          {
            name: "Break out of readable line width",
            desc: "Expand wide diagrams centered beyond the text column up to max width.",
            control: {
              type: "toggle",
              key: "breakoutEnabled",
              defaultValue: DEFAULT_SETTINGS.breakoutEnabled
            }
          },
          {
            name: "Max diagram width (px)",
            desc: "Maximum breakout width in pixels (default 1120).",
            control: {
              type: "number",
              key: "maxWidthPx",
              min: 400,
              step: 10,
              defaultValue: DEFAULT_SETTINGS.maxWidthPx,
              validate: (value) =>
                Number.isFinite(value) && value >= 400 ? undefined : "Must be at least 400 px."
            }
          },
          {
            name: "Minimum diagram height (px)",
            desc: "Prevents wide horizontal diagrams from shrinking into unreadable thin strips (default 240).",
            control: {
              type: "number",
              key: "minHeightPx",
              min: 100,
              step: 10,
              defaultValue: DEFAULT_SETTINGS.minHeightPx,
              validate: (value) =>
                Number.isFinite(value) && value >= 100 ? undefined : "Must be at least 100 px."
            }
          },
          {
            name: "Minimum initial scale",
            desc: "Floor scale ratio (e.g. 0.75 = 75%) before enabling horizontal drag-to-pan.",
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
                  : "Must be between 0.25 and 1.5."
            }
          },
          {
            name: "Enable mouse wheel zoom by default",
            desc: "When off, hold Ctrl/Cmd + wheel or click the toolbar wheel zoom button so normal page scrolling is preserved.",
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
        heading: "Motion and interactions",
        items: [
          {
            name: "Enable flowing edge animation",
            desc: "Animate dashed flow lines across edges (or focused edges while a node is selected).",
            control: {
              type: "toggle",
              key: "motionEnabled",
              defaultValue: DEFAULT_SETTINGS.motionEnabled
            }
          },
          {
            name: "Focus center mode (global)",
            desc: "Automatically center the selected node or subgraph whenever selecting or switching elements.",
            control: {
              type: "toggle",
              key: "focusCenterMode",
              defaultValue: DEFAULT_SETTINGS.focusCenterMode
            }
          },
          {
            name: "Hover relation preview",
            desc: "Preview connected edges and neighbor nodes when hovering a node or edge (without dimming the diagram).",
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
        heading: "Capabilities",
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
      case "presetId":
        return s.presetId;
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
      case "presetId":
        if (typeof value === "string") {
          s.presetId = value;
          await this.host.saveSettings();
          this.host.refreshAllDiagrams();
        }
        break;
      case "enableAtomOverrides":
        s.enableAtomOverrides = Boolean(value);
        await this.host.saveSettings();
        this.host.refreshAllDiagrams();
        this.update();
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

    this.renderStyleSection(containerEl);
    this.renderViewportSection(containerEl);
    this.renderMotionSection(containerEl);
    this.renderPluginsSection(containerEl);
  }

  private renderStyleSection(containerEl: HTMLElement): void {
    new Setting(containerEl).setName("Visual style and composable atoms").setHeading();

    new Setting(containerEl)
      .setName("Default preset")
      .setDesc("Select the default visual preset for Mermaid diagrams.")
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
      .setName("Mix style atoms manually")
      .setDesc("Override individual palette, geometry, canvas, typography, or motion atoms on top of the active preset.")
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
        "Palette atom",
        this.host.styleRegistry.listPalettes().map((a) => [a.id, a.name]),
        this.host.settings.atomOverrides.palette,
        (value) => {
          this.host.settings.atomOverrides.palette = value || undefined;
        }
      );
      this.addAtomDropdown(
        containerEl,
        "Geometry atom",
        this.host.styleRegistry.listGeometries().map((a) => [a.id, a.name]),
        this.host.settings.atomOverrides.geometry,
        (value) => {
          this.host.settings.atomOverrides.geometry = value || undefined;
        }
      );
      this.addAtomDropdown(
        containerEl,
        "Canvas pattern atom",
        this.host.styleRegistry.listCanvases().map((a) => [a.id, a.name]),
        this.host.settings.atomOverrides.canvas,
        (value) => {
          this.host.settings.atomOverrides.canvas = value || undefined;
        }
      );
      this.addAtomDropdown(
        containerEl,
        "Typography atom",
        this.host.styleRegistry.listTypographies().map((a) => [a.id, a.name]),
        this.host.settings.atomOverrides.typography,
        (value) => {
          this.host.settings.atomOverrides.typography = value || undefined;
        }
      );
      this.addAtomDropdown(
        containerEl,
        "Motion atom",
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
        customStatusEl.textContent = `JSON error: ${result.error}`;
        customStatusEl.classList.add("is-error");
      } else {
        customStatusEl.textContent = `Loaded ${result.presets.length} custom preset(s).`;
        customStatusEl.classList.remove("is-error");
      }
    };
    updateStatusText(this.host.settings.customPresetsJson);

    new Setting(containerEl)
      .setName("Custom presets JSON")
      .setDesc("Array of ThemePreset objects (supports extends, atom IDs, and token overrides).")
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
    new Setting(containerEl).setName("Breakout viewport and sizing").setHeading();

    new Setting(containerEl)
      .setName("Break out of readable line width")
      .setDesc("Expand wide diagrams centered beyond the text column up to max width.")
      .addToggle((toggle) => {
        toggle.setValue(this.host.settings.breakoutEnabled);
        toggle.onChange(async (value) => {
          this.host.settings.breakoutEnabled = value;
          await this.host.saveSettings();
          this.host.refreshAllDiagrams();
        });
      });

    new Setting(containerEl)
      .setName("Max diagram width (px)")
      .setDesc("Maximum breakout width in pixels (default 1120).")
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
      .setName("Minimum diagram height (px)")
      .setDesc("Prevents wide horizontal diagrams from shrinking into unreadable thin strips (default 240).")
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
      .setName("Minimum initial scale")
      .setDesc("Floor scale ratio (e.g. 0.75 = 75%) before enabling horizontal drag-to-pan.")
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
      .setName("Enable mouse wheel zoom by default")
      .setDesc("When off, hold Ctrl/Cmd + wheel or click the toolbar wheel zoom button so normal page scrolling is preserved.")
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
    new Setting(containerEl).setName("Motion and interactions").setHeading();

    new Setting(containerEl)
      .setName("Enable flowing edge animation")
      .setDesc("Animate dashed flow lines across edges (or focused edges while a node is selected).")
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
      .setName("Focus center mode (global)")
      .setDesc("Automatically center the selected node or subgraph whenever selecting or switching elements.")
      .addToggle((toggle) => {
        toggle.setValue(this.host.settings.focusCenterMode);
        toggle.onChange(async (value) => {
          this.host.settings.focusCenterMode = value;
          await this.host.saveSettings();
          this.host.broadcastSettingsChange();
        });
      });

    new Setting(containerEl)
      .setName("Hover relation preview")
      .setDesc("Preview connected edges and neighbor nodes when hovering a node or edge (without dimming the diagram).")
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
    new Setting(containerEl).setName("Capabilities").setHeading();

    for (const plugin of this.host.listDiagramPlugins()) {
      new Setting(containerEl)
        .setName(plugin.name)
        .setDesc(plugin.description)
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
    options: Array<[string, string]>,
    currentValue: string | undefined,
    assign: (value: string) => void
  ): void {
    new Setting(containerEl).setName(label).addDropdown((dropdown) => {
      dropdown.addOption("", "From preset");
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
