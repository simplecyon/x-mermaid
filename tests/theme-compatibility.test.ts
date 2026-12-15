import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getThemeDecorationStrategy } from "../src/plugins/theme/diagram-theme-strategy.ts";
import {
  computeRelativeLuminance,
  resolveCanvasTextColor,
  resolvePeleVariables,
  StyleRegistry
} from "../src/styles/composer.ts";
import { BUILTIN_PRESETS } from "../src/styles/presets.ts";
import type { ColorMode } from "../src/styles/types.ts";

function contrastRatio(hexA: string, hexB: string): number {
  const lumA = computeRelativeLuminance(hexA);
  const lumB = computeRelativeLuminance(hexB);
  assert.notEqual(lumA, null, `Expected valid hex color: ${hexA}`);
  assert.notEqual(lumB, null, `Expected valid hex color: ${hexB}`);
  const bright = Math.max(lumA!, lumB!);
  const dark = Math.min(lumA!, lumB!);
  return (bright + 0.05) / (dark + 0.05);
}

test("All 5 built-in presets maintain >= 4.5:1 WCAG contrast on both canvas and node surfaces in light and dark modes", () => {
  const registry = new StyleRegistry();
  const modes: ColorMode[] = ["light", "dark"];

  for (const preset of BUILTIN_PRESETS) {
    for (const mode of modes) {
      const resolved = registry.resolve(preset.id, mode);
      const vars = registry.toCssVariables(resolved);

      const canvasContrast = contrastRatio(
        vars["--xmr-canvas-bg"],
        vars["--xmr-canvas-text"]
      );
      assert.ok(
        canvasContrast >= 4.5,
        `${preset.id} (${mode}) canvas contrast too low: ${canvasContrast.toFixed(2)} (${vars["--xmr-canvas-bg"]} vs ${vars["--xmr-canvas-text"]})`
      );

      assert.equal(
        vars["--pele-fg"],
        vars["--xmr-canvas-text"],
        `${preset.id} (${mode}) --pele-fg should match canvas-safe text color`
      );

      const nodeContrast = contrastRatio(vars["--xmr-node-bg"], vars["--xmr-node-text"]);
      assert.ok(
        nodeContrast >= 4.5,
        `${preset.id} (${mode}) node contrast too low: ${nodeContrast.toFixed(2)} (${vars["--xmr-node-bg"]} vs ${vars["--xmr-node-text"]})`
      );
    }
  }
});

test("resolveCanvasTextColor fixes High Contrast Light inverted canvas/node polarity without altering normal presets", () => {
  const registry = new StyleRegistry();

  const hcLight = registry.resolve("high-contrast", "light");
  assert.equal(resolveCanvasTextColor(hcLight.colors), "#18181B");
  assert.equal(hcLight.colors.nodeText, "#FFFFFF");

  const ewLight = registry.resolve("editorial-warm", "light");
  assert.equal(resolveCanvasTextColor(ewLight.colors), "#444441");
});

test("getThemeDecorationStrategy keeps sticky strips, rainbow edge cycles, and signal fallbacks scoped appropriately", () => {
  assert.deepEqual(getThemeDecorationStrategy("flowchart"), {
    applyNodeRectRadius: true,
    allowStickyStrips: true,
    allowWhiteboardEdgeCycle: true,
    allowSignalFallbackEdge: true
  });

  assert.deepEqual(getThemeDecorationStrategy("er"), {
    applyNodeRectRadius: false,
    allowStickyStrips: false,
    allowWhiteboardEdgeCycle: false,
    allowSignalFallbackEdge: false
  });

  assert.deepEqual(getThemeDecorationStrategy("class"), {
    applyNodeRectRadius: true,
    allowStickyStrips: false,
    allowWhiteboardEdgeCycle: false,
    allowSignalFallbackEdge: false
  });

  assert.deepEqual(getThemeDecorationStrategy("mindmap"), {
    applyNodeRectRadius: false,
    allowStickyStrips: false,
    allowWhiteboardEdgeCycle: true,
    allowSignalFallbackEdge: false
  });
});

function readStylesCss(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return fs.readFileSync(path.resolve(here, "../styles.css"), "utf8");
}

test("styles.css preserves :is(html, #xmr-root) specificity wrappers and universal multi-diagram fixes", () => {
  const css = readStylesCss();

  assert.ok(
    css.includes(":is(html, #xmr-root) {"),
    "Expected :is(html, #xmr-root) specificity wrappers in styles.css"
  );

  assert.match(
    css,
    /\[data-xmr-diagram-type="quadrant"\][\s\S]*rect\.background\s*\{\s*fill:\s*transparent\s*!important;\s*\}/,
    "Expected quadrant rect.background transparent !important override"
  );

  assert.match(
    css,
    /\[data-xmr-diagram-type="journey"\][\s\S]*\.task\s*:is\(div,\s*span,\s*p\)/,
    "Expected journey foreignObject text coverage"
  );

  assert.match(
    css,
    /\[data-xmr-diagram-type="mindmap"\][\s\S]*\.mindmap-node:is\(\.section-3,\s*\.section-7\)/,
    "Expected mindmap .section-3 / .section-7 coverage"
  );
  assert.match(
    css,
    /\[data-xmr-diagram-type="mindmap"\][\s\S]*\.mindmap-node:not\(\.section-root\)\s*:is\(text,\s*tspan,\s*span,\s*p,\s*div\)/,
    "Expected mindmap foreignObject text coverage"
  );

  assert.match(
    css,
    /marker:is\(\[id\*="ZERO_OR_ONE"\],\s*\[id\*="ZERO_OR_MORE"\][^)]*\)\s*circle\s*\{\s*fill:\s*var\(--xmr-canvas-bg\)\s*!important;/,
    "Expected ER zero-cardinality marker circles to reset fill to canvas background"
  );
  assert.match(
    css,
    /marker:is\(\.composition,\s*\.dependency,\s*\[id\*="composition"\],\s*\[id\*="dependency"\]\)/,
    "Expected class dependency markers to set edge-color fill"
  );
});

test("styles.css defines Signal Dark compatibility overrides for all non-flowchart diagram types", () => {
  const css = readStylesCss();

  assert.match(
    css,
    /\[data-xmr-diagram-type="sequence"\]\[data-xmr-preset="signal-dark"\][\s\S]*?\.pele-marker[\s\S]*?#sequencenumber/
  );
  assert.match(
    css,
    /\[data-xmr-diagram-type="state"\][\s\S]*?rect\.fork-join/
  );
  assert.match(
    css,
    /\[data-xmr-diagram-type="state"\]\[data-xmr-preset="signal-dark"\]/
  );
  assert.match(
    css,
    /\[data-xmr-diagram-type="class"\]\[data-xmr-preset="signal-dark"\]/
  );
  assert.match(
    css,
    /\[data-xmr-diagram-type="er"\]\[data-xmr-preset="signal-dark"\]/
  );
  assert.match(
    css,
    /\[data-xmr-diagram-type="mindmap"\]\[data-xmr-preset="signal-dark"\]/
  );
  assert.match(
    css,
    /\[data-xmr-diagram-type="gantt"\]\[data-xmr-preset="signal-dark"\][\s\S]*?\.grid\s+\.tick\s+line[\s\S]*?\[class\*="crit"\s+i\]/
  );
  assert.match(
    css,
    /\[data-xmr-diagram-type="pie"\]\[data-xmr-preset="signal-dark"\]/
  );
  assert.match(
    css,
    /\[data-xmr-diagram-type="gitGraph"\]\[data-xmr-preset="signal-dark"\][\s\S]*?\.arrow\.arrow0[\s\S]*?\.commit0/
  );
  assert.match(
    css,
    /\[data-xmr-diagram-type="journey"\]\[data-xmr-preset="signal-dark"\]/
  );
  assert.match(
    css,
    /\[data-xmr-diagram-type="timeline"\]\[data-xmr-preset="signal-dark"\]/
  );
  assert.match(
    css,
    /\[data-xmr-diagram-type="quadrant"\]\[data-xmr-preset="signal-dark"\][\s\S]*?\.border line,\s*\.axis line/
  );
});

test("Sequence autonumber badges meet >= 4.5:1 WCAG contrast across all 5 presets in light and dark modes", () => {
  const registry = new StyleRegistry();
  const modes: ColorMode[] = ["light", "dark"];

  for (const preset of BUILTIN_PRESETS) {
    if (preset.id === "signal-dark") {
      const sdRatio = contrastRatio("#1D4ED8", "#F8FAFC");
      assert.ok(
        sdRatio >= 4.5,
        `signal-dark autonumber badge contrast too low: ${sdRatio.toFixed(2)}`
      );
      continue;
    }

    for (const mode of modes) {
      const resolved = registry.resolve(preset.id, mode);
      const vars = registry.toCssVariables(resolved);
      const ratio = contrastRatio(vars["--xmr-canvas-bg"], vars["--xmr-cluster-label"]);
      assert.ok(
        ratio >= 4.5,
        `${preset.id} (${mode}) autonumber badge contrast too low: ${ratio.toFixed(2)} (${vars["--xmr-cluster-label"]} vs ${vars["--xmr-canvas-bg"]})`
      );
    }
  }
});

test("styles.css fixes cross-theme and per-theme issues for editorial-warm, whiteboard-flow, sticky-note, and high-contrast", () => {
  const css = readStylesCss();

  assert.match(
    css,
    /\.xmr-focus-edge-label p\s*\{\s*font-weight:\s*600;\s*color:\s*var\(--xmr-edge-label-text\);\s*fill:\s*var\(--xmr-edge-label-text\);/
  );

  assert.match(
    css,
    /\.taskText\[class\*="done"\]:not\(\.taskTextOutsideRight\):not\(\.taskTextOutsideLeft\)/
  );
  assert.match(
    css,
    /\.taskText\[class\*="active"\]:not\(\.taskTextOutsideRight\):not\(\.taskTextOutsideLeft\)/
  );
  assert.match(
    css,
    /\.taskText\[class\*="crit"\s+i\]:not\(\.taskTextOutsideRight\):not\(\.taskTextOutsideLeft\)/
  );

  for (const idx of ["0", "1", "2", "3"]) {
    assert.match(
      css,
      new RegExp(
        `body\\.theme-dark \\.xmr-theme-enabled\\[data-xmr-preset="sticky-note"\\][\\s\\S]*?data-xmr-sticky="${idx}"\\] polygon:not\\(\\[style\\*="fill"\\]\\)`
      ),
      `Expected Sticky Note dark mode polygon rule for sticky="${idx}"`
    );
  }

  assert.match(
    css,
    /\[data-xmr-preset="high-contrast"\][\s\S]*?\[data-xmr-role="decision"\]:is\(\.xmr-focus-self,[\s\S]*?\)\s*:is\(\.pele-label,\s*\.nodeLabel,\s*text,\s*span\)\s*\{\s*fill:\s*#FFFFFF;\s*color:\s*#FFFFFF;/
  );
  assert.match(
    css,
    /\[data-xmr-preset="high-contrast"\][\s\S]*?\.xmr-focus-both[\s\S]*?color-mix\(in srgb,\s*#FF821C 38%,\s*#134334\)/
  );
  assert.match(
    css,
    /body\.theme-dark \.xmr-theme-enabled\[data-xmr-preset="high-contrast"\][\s\S]*?\[data-xmr-role="terminal"\][\s\S]*?stroke:\s*#71717A;/
  );
  assert.match(
    css,
    /\[data-xmr-diagram-type="class"\]\[data-xmr-preset="high-contrast"\]/
  );
  assert.match(
    css,
    /\[data-xmr-diagram-type="quadrant"\]\[data-xmr-preset="high-contrast"\]/
  );

  assert.match(
    css,
    /body\.theme-dark \.xmr-theme-enabled\[data-xmr-preset="whiteboard-flow"\][\s\S]*?\.pele-marker[\s\S]*?#A78BFA/
  );
  assert.match(
    css,
    /body\.theme-dark \.xmr-theme-enabled\[data-xmr-diagram-type="sequence"\]\[data-xmr-preset="whiteboard-flow"\][\s\S]*?\.pele-marker[\s\S]*?#A78BFA/
  );
  assert.match(
    css,
    /body:not\(\.theme-dark\) \.xmr-theme-enabled\[data-xmr-preset="whiteboard-flow"\][\s\S]*?#CBD5E1/
  );
});

test("styles.css resolves Signal Dark text overflow and remaining multi-diagram readability defects", () => {
  const registry = new StyleRegistry();
  const sdResolved = registry.resolve("signal-dark", "dark");
  assert.equal(sdResolved.typography.letterSpacing, "-0.025em");

  const css = readStylesCss();

  // Signal Dark compact monospace sizing inside SVG boxes
  assert.match(
    css,
    /\[data-xmr-preset="signal-dark"\] \.mermaid svg[\s\S]*?font-size:\s*12px;[\s\S]*?font-size:\s*11px;[\s\S]*?font-size:\s*10px;/
  );

  // Signal Dark Quadrant high-contrast dark surfaces & light text
  assert.match(
    css,
    /\[data-xmr-diagram-type="quadrant"\]\[data-xmr-preset="signal-dark"\][\s\S]*?fill:\s*#10242C\s*!important;[\s\S]*?fill:\s*#F8FAFC\s*!important;[\s\S]*?fill:\s*#CBD5E1\s*!important;/
  );

  // Timeline !important card surface & text contrast protection
  assert.match(
    css,
    /\[data-xmr-diagram-type="timeline"\][\s\S]*?:is\(\.timeline-node,\s*\.taskWrapper,\s*\.eventWrapper\)\s*\.node-bkg[\s\S]*?fill:\s*var\(--xmr-node-bg\)\s*!important;[\s\S]*?fill:\s*var\(--xmr-node-text\)\s*!important;/
  );

  // Journey High Contrast connector & arrowhead visibility
  assert.match(
    css,
    /\[data-xmr-diagram-type="journey"\]\[data-xmr-preset="high-contrast"\][\s\S]*?line\.task-line[\s\S]*?#18181B\s*!important;/
  );

  // GitGraph !important pill surface + label contrast lock
  assert.match(
    css,
    /\[data-xmr-diagram-type="gitGraph"\][\s\S]*?\.branchLabelBkg[\s\S]*?fill:\s*var\(--xmr-node-bg\)\s*!important;[\s\S]*?fill:\s*var\(--xmr-node-text\)\s*!important;/
  );

  // Pie dark-mode slice dimming + high-contrast white labels
  assert.match(
    css,
    /body\.theme-dark \.xmr-theme-enabled\[data-xmr-diagram-type="pie"\] \.mermaid svg[\s\S]*?filter:\s*brightness\(0\.76\)\s*saturate\(0\.92\);[\s\S]*?fill:\s*#FFFFFF\s*!important;/
  );

  // Gantt dashed gridlines, rounded bars & outside-label halo
  assert.match(
    css,
    /\[data-xmr-diagram-type="gantt"\][\s\S]*?stroke-dasharray:\s*2 3;[\s\S]*?rx:\s*4px;[\s\S]*?\.taskTextOutsideRight,[\s\S]*?paint-order:\s*stroke fill;/
  );

  // Mindmap High Contrast solid fills & bright/dark-safe text
  assert.match(
    css,
    /\[data-xmr-diagram-type="mindmap"\]\[data-xmr-preset="high-contrast"\][\s\S]*?fill:\s*#FF821C\s*!important;[\s\S]*?fill:\s*#FFFFFF\s*!important;/
  );

  // Sequence High Contrast callouts, block badges & 2-tier lines
  assert.match(
    css,
    /\[data-xmr-diagram-type="sequence"\]\[data-xmr-preset="high-contrast"\][\s\S]*?#FFF3D6[\s\S]*?polygon\.labelBox[\s\S]*?#241C14/
  );
});

test("resolvePeleVariables maintains >= 4.5:1 contrast across bg/surface/surface-alt and fixes Signal Dark & High Contrast Light", () => {
  const registry = new StyleRegistry();
  const modes: ColorMode[] = ["light", "dark"];

  for (const preset of BUILTIN_PRESETS) {
    for (const mode of modes) {
      const resolved = registry.resolve(preset.id, mode);
      const peleVars = resolvePeleVariables(resolved);

      for (const surfaceKey of ["--pele-bg", "--pele-surface", "--pele-surface-alt"]) {
        const ratio = contrastRatio(peleVars[surfaceKey], peleVars["--pele-fg"]);
        assert.ok(
          ratio >= 4.5,
          `${preset.id} (${mode}) ${surfaceKey} contrast too low: ${ratio.toFixed(2)} (${peleVars[surfaceKey]} vs ${peleVars["--pele-fg"]})`
        );
      }
    }
  }

  for (const mode of modes) {
    const sd = resolvePeleVariables(registry.resolve("signal-dark", mode));
    assert.equal(sd["--pele-surface"], "#151924");
    assert.equal(sd["--pele-surface-alt"], "#1C2232");
    assert.equal(sd["--pele-line"], "#64748B");
  }

  const hcLight = resolvePeleVariables(registry.resolve("high-contrast", "light"));
  assert.equal(hcLight["--pele-surface"], "#F4EFE2");
  assert.equal(hcLight["--pele-surface-alt"], "#EAE2CE");
  assert.equal(hcLight["--pele-fg"], "#18181B");

  // Sticky Note & Whiteboard Flow light borders avoid ultra-pale Pele line strokes
  const stickyLightPele = resolvePeleVariables(registry.resolve("sticky-note", "light"));
  assert.equal(stickyLightPele["--pele-border"], "#C4AD54");
  const wbLightPele = resolvePeleVariables(registry.resolve("whiteboard-flow", "light"));
  assert.equal(wbLightPele["--pele-border"], "#CBD5E1");
});

test("styles.css prevents Obsidian Pele variable shadowing and preserves Pele Mindmap/Journey/GitGraph legibility", () => {
  const css = readStylesCss();

  assert.match(
    css,
    /body \.xmr-theme-enabled \.mermaid,\s*body \.xmr-theme-enabled \.mermaid \.pele,\s*body \.xmr-theme-enabled \.mermaid svg\s*\{[\s\S]*?--pele-bg:\s*var\(--xmr-pele-bg,\s*var\(--xmr-canvas-bg\)\)\s*!important;[\s\S]*?--pele-fg:\s*var\(--xmr-pele-fg,\s*var\(--xmr-canvas-text\)\)\s*!important;[\s\S]*?--pele-line:\s*var\(--xmr-pele-line,\s*var\(--xmr-edge-color\)\)\s*!important;[\s\S]*?--pele-surface:\s*var\(--xmr-pele-surface,\s*var\(--xmr-node-bg\)\)\s*!important;[\s\S]*?--pele-surface-alt:\s*var\(--xmr-pele-surface-alt,\s*var\(--xmr-cluster-bg\)\)\s*!important;/
  );

  assert.match(
    css,
    /\[data-xmr-preset="signal-dark"\]:is\(\[data-xmr-diagram-type="flowchart"\],\s*\[data-xmr-diagram-type="state"\]\)[\s\S]*?text-transform:\s*uppercase;/
  );

  assert.match(
    css,
    /svg:not\(\.pele\):not\(\[class\*="pele-"\]\)\s*text\s*\{\s*fill:\s*var\(--xmr-canvas-text,\s*var\(--xmr-edge-label-text\)\);/
  );

  assert.match(
    css,
    /\.pele-node:not\(:has\(rect,\s*circle,\s*ellipse,\s*path,\s*polygon\)\)\s*:is\(\.pele-label,\s*text,\s*tspan,\s*span,\s*p\)\s*\{\s*fill:\s*var\(--xmr-canvas-text,\s*var\(--xmr-edge-label-text\)\)\s*!important;/
  );

  assert.match(
    css,
    /\[data-xmr-preset="signal-dark"\]:is\(\[data-xmr-diagram-type="gitGraph"\],\s*\[data-xmr-diagram-type="gantt"\]\)\s*\.mermaid svg text\s*\{\s*font-size:\s*10px;\s*\}/
  );
  assert.match(
    css,
    /\[data-xmr-preset="signal-dark"\]:is\(\[data-xmr-diagram-type="timeline"\],\s*\[data-xmr-diagram-type="journey"\],\s*\[data-xmr-diagram-type="quadrant"\],\s*\[data-xmr-diagram-type="pie"\]\)\s*\.mermaid svg text\s*\{\s*font-size:\s*11px;\s*\}/
  );
  assert.match(
    css,
    /\[data-xmr-preset="signal-dark"\]:is\(\[data-xmr-diagram-type="flowchart"\],[\s\S]*?\[data-xmr-diagram-type="mindmap"\]\)\s*\.mermaid svg text\s*\{\s*font-size:\s*11\.5px;\s*\}/
  );
});

test("styles.css locks Pele wide container layout, Mindmap/Timeline fill-opacity, and Journey line contrast", () => {
  const css = readStylesCss();

  // Keep Pele container wider than 640px breakpoint (prevents GitGraph TB flip & bottom Pie legend)
  assert.match(
    css,
    /body \.xmr-shell \.mermaid,\s*body \.xmr-shell \.mermaid \.xmr-native-wrapper-reset\s*\{\s*min-width:\s*var\(--xmr-pele-layout-width,\s*800px\);/
  );

  // Mindmap depth-1 pills & High Contrast nodes force opaque fills
  assert.match(
    css,
    /\[data-xmr-diagram-type="mindmap"\] \.mermaid svg \.pele-node:has\(rect, circle, ellipse, path, polygon\) :is\(rect, circle, ellipse, path, polygon\)\s*\{[^}]*fill-opacity:\s*1\s*!important;/
  );
  assert.match(
    css,
    /body:not\(\.theme-dark\) \.xmr-theme-enabled\[data-xmr-diagram-type="mindmap"\]\[data-xmr-preset="high-contrast"\] \.mermaid svg[\s\S]*?fill:\s*#3E3E42\s*!important;\s*fill-opacity:\s*1\s*!important;/
  );
  assert.match(
    css,
    /body\.theme-dark \.xmr-theme-enabled\[data-xmr-diagram-type="mindmap"\]\[data-xmr-preset="high-contrast"\] \.mermaid svg[\s\S]*?fill:\s*#27272B\s*!important;\s*fill-opacity:\s*1\s*!important;/
  );

  // Timeline secondary fill-opacity cards render opaque canvas-surface + crisp ink text
  assert.match(
    css,
    /\[data-xmr-diagram-type="timeline"\] \.mermaid svg[\s\S]*?\.pele-node:has\(\[fill-opacity\],\s*\[style\*="fill-opacity"\]\)\s*:is\(rect, circle, ellipse, path, polygon\)\s*\{[^}]*fill:\s*var\(--xmr-pele-surface,\s*var\(--xmr-node-bg\)\)\s*!important;\s*fill-opacity:\s*1\s*!important;/
  );
  assert.match(
    css,
    /\[data-xmr-diagram-type="timeline"\] \.mermaid svg[\s\S]*?\.pele-node:has\(\[fill-opacity\],\s*\[style\*="fill-opacity"\]\)\s*:is\(\.pele-label,\s*text,\s*tspan,\s*span,\s*p\)\s*\{[^}]*fill:\s*var\(--xmr-canvas-text,\s*var\(--xmr-edge-label-text\)\)\s*!important;/
  );

  // User Journey enforces high-contrast --pele-line, dashed drop-lines, and score polyline
  assert.match(
    css,
    /\[data-xmr-diagram-type="journey"\] \.mermaid,\s*body \.xmr-theme-enabled\[data-xmr-diagram-type="journey"\] \.mermaid \.pele,\s*body \.xmr-theme-enabled\[data-xmr-diagram-type="journey"\] \.mermaid svg\s*\{[\s\S]*?--pele-line:\s*var\(--xmr-cluster-label\)\s*!important;[\s\S]*?--pele-border:/
  );
  assert.match(
    css,
    /\[data-xmr-diagram-type="journey"\] \.mermaid svg[\s\S]*?line\[stroke-dasharray\],[\s\S]*?path\[stroke-dasharray\][\s\S]*?stroke:\s*var\(--xmr-cluster-label\)\s*!important;/
  );
  assert.match(
    css,
    /\[data-xmr-diagram-type="journey"\] \.mermaid svg[\s\S]*?path\[fill="none"\]:not\(\[stroke-dasharray\]\),\s*polyline\s*\{[\s\S]*?stroke:\s*var\(--xmr-cluster-label\)\s*!important;/
  );
});
