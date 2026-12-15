import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_SETTINGS } from "../src/settings/types.ts";
import {
  computeDashCycle,
  parseCustomPresetsJson,
  resolveEffectivePresetId,
  StyleRegistry
} from "../src/styles/composer.ts";

test("StyleRegistry resolves built-in presets in light and dark modes", () => {
  const registry = new StyleRegistry();
  const warmLight = registry.resolve("editorial-warm", "light");
  const warmDark = registry.resolve("editorial-warm", "dark");

  assert.equal(warmLight.colors.canvasBg, "#FCFBF8");
  assert.equal(warmLight.colors.accentDecisionBg, "#FAEEDA");
  assert.equal(warmDark.colors.canvasBg, "#1C1B18");
  assert.equal(warmDark.mode, "dark");

  const vars = registry.toCssVariables(warmLight);
  assert.equal(vars["--xmr-canvas-bg"], "#FCFBF8");
  assert.equal(vars["--xmr-node-radius"], "8px");
  assert.equal(vars["--xmr-motion-dasharray"], "8 6");
  assert.equal(vars["--xmr-motion-cycle"], "28");
  assert.equal(computeDashCycle("8 6"), 28);
  assert.equal(computeDashCycle("10 6"), 32);
  assert.equal(computeDashCycle("5"), 20);
  // Pele variables
  assert.equal(vars["--pele-bg"], "#FCFBF8");
  assert.equal(vars["--pele-surface"], "#F1EFE8");
  assert.equal(vars["--pele-line"], "#898781");
  assert.equal(vars["--pele-border"], "#5F5E5A");
  assert.equal(vars["--pele-radius"], "8px");
  assert.equal(vars["--pele-fg"], "#444441");
});

test("StyleRegistry supports extends inheritance, overrides, and cycle protection", () => {
  const registry = new StyleRegistry();
  const parsed = parseCustomPresetsJson(
    JSON.stringify([
      {
        id: "warm-dots",
        name: "Warm Dots",
        extends: "editorial-warm",
        canvas: "subtle-dots",
        overrides: {
          geometry: { nodeRadius: 12 }
        }
      },
      {
        id: "cycle-a",
        name: "Cycle A",
        extends: "cycle-b"
      },
      {
        id: "cycle-b",
        name: "Cycle B",
        extends: "cycle-a",
        palette: "whiteboard-flow"
      }
    ])
  );

  assert.equal(parsed.error, undefined);
  registry.setCustomPresets(parsed.presets);

  const warmDots = registry.resolve("warm-dots", "light");
  assert.equal(warmDots.colors.canvasBg, "#FCFBF8");
  assert.equal(warmDots.canvas.pattern, "dots");
  assert.equal(warmDots.geometry.nodeRadius, 12);

  const cycle = registry.resolve("cycle-a", "dark");
  assert.equal(cycle.colors.canvasBg, "#111620");
});

test("StyleRegistry applies ad-hoc atom overrides and rejects malformed JSON", () => {
  const registry = new StyleRegistry();
  const mixed = registry.resolve("editorial-warm", "light", {
    canvas: "drafting-grid",
    motion: "pulse-stream"
  });
  assert.equal(mixed.canvas.pattern, "grid");
  assert.equal(mixed.motion.speedSeconds, 0.8);

  const badJson = parseCustomPresetsJson("{bad");
  assert.ok(badJson.error);
  const badShape = parseCustomPresetsJson('[{"name":"Missing ID"}]');
  assert.ok(badShape.error);
});

test("StyleRegistry provides Editorial Warm plus four reference-driven themes and falls back removed IDs", () => {
  const registry = new StyleRegistry();
  const presetIds = registry.listPresets().map((p) => p.id);

  assert.deepEqual(presetIds, [
    "editorial-warm",
    "whiteboard-flow",
    "sticky-note",
    "high-contrast",
    "signal-dark"
  ]);

  // Removed presets fall back gracefully to default editorial-warm
  for (const oldId of ["clean-slate", "blueprint-tech", "swiss-ikb", "indigo-porcelain"]) {
    assert.equal(presetIds.includes(oldId), false);
    assert.equal(registry.resolve(oldId, "light").presetId, "editorial-warm");
  }

  const wbLight = registry.resolve("whiteboard-flow", "light");
  assert.equal(wbLight.colors.canvasBg, "#FCFDFF");
  assert.equal(wbLight.canvas.pattern, "dots");
  assert.equal(wbLight.geometry.nodeRadius, 12);
  assert.equal(wbLight.geometry.nodeShadow, "soft");

  const stickyLight = registry.resolve("sticky-note", "light");
  assert.equal(stickyLight.colors.canvasBg, "#FAFBFC");
  assert.equal(stickyLight.colors.nodeBg, "#FEF7D6");
  assert.equal(stickyLight.geometry.nodeRadius, 10);

  const hcLight = registry.resolve("high-contrast", "light");
  assert.equal(hcLight.colors.canvasBg, "#FFFBF0");
  assert.equal(hcLight.colors.nodeBg, "#3E3E42");
  assert.equal(hcLight.colors.nodeText, "#FFFFFF");
  assert.equal(hcLight.colors.accentDecisionBg, "#FF821C");
  assert.equal(hcLight.canvas.pattern, "grid");
  assert.equal(hcLight.canvas.patternSize, 26);

  // Signal Dark stays obsidian dark in both light and dark modes
  const signalLight = registry.resolve("signal-dark", "light");
  const signalDark = registry.resolve("signal-dark", "dark");
  assert.equal(signalLight.colors.canvasBg, "#0D0E12");
  assert.equal(signalDark.colors.canvasBg, "#0D0E12");
  assert.equal(signalLight.canvas.pattern, "dots");
  assert.equal(signalLight.geometry.nodeRadius, 0);
});

test("resolveEffectivePresetId switches to Signal Dark in dark mode when enabled and honors per-diagram overrides", () => {
  assert.equal(DEFAULT_SETTINGS.autoSignalDarkInDarkMode, true);

  assert.equal(
    resolveEffectivePresetId({
      defaultPresetId: "editorial-warm",
      colorMode: "light",
      autoSignalDarkInDarkMode: true
    }),
    "editorial-warm"
  );

  assert.equal(
    resolveEffectivePresetId({
      defaultPresetId: "editorial-warm",
      colorMode: "dark",
      autoSignalDarkInDarkMode: true
    }),
    "signal-dark"
  );

  assert.equal(
    resolveEffectivePresetId({
      defaultPresetId: "whiteboard-flow",
      colorMode: "dark",
      autoSignalDarkInDarkMode: false
    }),
    "whiteboard-flow"
  );

  assert.equal(
    resolveEffectivePresetId({
      defaultPresetId: "editorial-warm",
      colorMode: "dark",
      autoSignalDarkInDarkMode: true,
      presetOverrideId: "high-contrast"
    }),
    "high-contrast"
  );

  assert.equal(
    resolveEffectivePresetId({
      defaultPresetId: "editorial-warm",
      colorMode: "light",
      autoSignalDarkInDarkMode: true,
      presetOverrideId: "sticky-note"
    }),
    "sticky-note"
  );
});
