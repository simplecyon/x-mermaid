import { PluginSettingTab, Setting, type App } from "obsidian";
import type { DiagramPlugin, XMermaidSettings } from "../core/types.ts";
import { parseCustomPresetsJson, type StyleRegistry } from "../styles/composer.ts";

export interface SettingsHostPlugin {
  settings: XMermaidSettings;
  styleRegistry: StyleRegistry;
  listDiagramPlugins(): DiagramPlugin[];
  saveSettings(): Promise<void>;
  refreshAllDiagrams(): void;
  broadcastSettingsChange(): void;
}

export class XMermaidSettingTab extends PluginSettingTab {
  private readonly host: SettingsHostPlugin;

  constructor(app: App, plugin: SettingsHostPlugin & import("obsidian").Plugin) {
    super(app, plugin);
    this.host = plugin;
  }

  display(): void {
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
          this.display();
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
      .setDesc("Array of ThemePreset objects (supports `extends` and atom IDs or token overrides).")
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
