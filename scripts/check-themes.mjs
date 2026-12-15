// Optional browser regression check. Run from the repo root with Mermaid 11
// and playwright-core installed, or pass paths via the environment below.
import { readFileSync } from "node:fs";
import { build } from "esbuild";
import { NativeMermaidAdapter } from "../src/adapters/native-mermaid.ts";

const { chromium } = await import(process.env.PLAYWRIGHT_CORE || "playwright-core");
const mermaidPath = process.env.MERMAID_JS || "node_modules/mermaid/dist/mermaid.min.js";
const adapter = new NativeMermaidAdapter();
const demo = readFileSync("docs/DEMO.md", "utf8");
const sources = Object.fromEntries(
  [...demo.matchAll(/```mermaid\r?\n([\s\S]+?)```/g)].map(([, source]) => [
    adapter.detectDiagramType(source), source
  ])
);
const bundle = await build({
  stdin: {
    contents: `export { ThemePlugin } from "./src/plugins/theme/theme-plugin.ts";
               export { StyleRegistry } from "./src/styles/composer.ts";`,
    resolveDir: process.cwd()
  },
  bundle: true, write: false, globalName: "xmr", format: "iife"
});

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  const page = await browser.newPage();
  await page.addScriptTag({ path: mermaidPath });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.addStyleTag({ path: "styles.css" });
  await page.addStyleTag({ content: "* { transition:none!important; animation:none!important }" });
  const result = await page.evaluate(async sources => {
    mermaid.initialize({ startOnLoad: false });
    Element.prototype.setCssProps = function (vars) {
      for (const [key, value] of Object.entries(vars)) this.style.setProperty(key, value);
    };
    const registry = new xmr.StyleRegistry();
    const theme = new xmr.ThemePlugin(registry);
    // Check computed paint, including Mermaid's own embedded ID-scoped rules.
    const cases = {
      flowchart: [".cluster rect|cluster-bg"],
      sequence: ["text.messageText|edge-label-text", "text.sectionTitle|cluster-label"],
      state: [".statediagram-state rect|node-bg", "circle.state-start|accent-primary-border"],
      class: [".outer-path path|node-bg", ".node span|node-text|color", "marker.composition|edge-color", "path.relation|edge-color|stroke"],
      er: [".outer-path path|node-bg", "marker.er path|edge-color|stroke", "path.relationshipLine|edge-color|stroke", ".node span|node-text|color"],
      mindmap: [".section-root circle|accent-primary-bg", ".section-root span|accent-primary-text|color"],
      gantt: [".titleText|edge-label-text", "rect.done0|accent-primary-bg",
        ".taskText.doneText0|accent-primary-text", ".taskTextOutsideRight|edge-label-text"],
      pie: [".legend text|edge-label-text", ".slice|edge-label-text"],
      gitGraph: [".branchLabel text|node-text", ".commit-label|edge-label-text", ".commit-label-bkg|edge-label-bg"],
      journey: ["text.task|node-text", "rect.task|node-bg", "text.legend|edge-label-text"],
      timeline: [".timeline-node.section--1 text|accent-primary-text", ".section-0 .node-bkg|node-bg"],
      quadrant: [".title text|edge-label-text", ".quadrant text|edge-label-text", ".data-point circle|edge-label-text"]
    };
    let checks = 0;
    const errors = [];
    for (const [diagramType, probes] of Object.entries(cases)) {
      const source = sources[diagramType];
      const { svg } = await mermaid.render("chart" + diagramType, source);
      const hostEl = document.body.appendChild(document.createElement("div"));
      hostEl.innerHTML = '<div class="mermaid">' + svg + "</div>";
      const mermaidEl = hostEl.querySelector(".mermaid");
      const svgEl = hostEl.querySelector("svg");
      const state = new Map();
      const ctx = {
        source, diagramType, hostEl, mermaidEl, svgEl,
        settings: { autoSignalDarkInDarkMode: false },
        getPluginState: key => state.get(key),
        setPluginState: (key, value) => state.set(key, value),
        registerToolbarItem() {}
      };
      for (const { id } of registry.listPresets()) {
        for (const mode of ["light", "dark"]) {
          document.body.className = "theme-" + mode;
          ctx.colorMode = mode;
          ctx.settings.presetId = id;
          theme.onTransform(ctx);
          for (const probe of probes) {
            const [selector, token, property = "fill"] = probe.split("|");
            const el = svgEl.querySelector(selector);
            const actual = el && getComputedStyle(el)[property];
            hostEl.style.color = "var(--xmr-" + token + ")";
            const expected = getComputedStyle(hostEl).color;
            checks++;
            if (actual !== expected) errors.push({ diagramType, id, mode, probe, actual, expected });
          }
        }
      }
      theme.onDestroy(ctx);
      hostEl.remove();
    }
    return { checks, errors };
  }, sources);
  console.log(result.checks, "checks,", result.errors.length, "failures");
  if (result.errors.length) {
    console.error(result.errors.slice(0, 10));
    process.exitCode = 1;
  }
} finally {
  await browser.close();
}
