# X-Mermaid

An Obsidian plugin for Mermaid diagrams that combines **composable visual themes**, **centered readable-width breakout** with pan/zoom and fullscreen preview, **flowing edge motion**, **1-hop topology highlighting**, and **inline label editing** with safe Markdown write-back.

Supports **Obsidian v1.5.0+** (Desktop & Mobile) and **English / 简体中文** UI (`Auto`, `English`, `简体中文`).

![X-Mermaid Hero Showcase](docs/assets/hero-showcase.png)

> [!TIP] Try the Interactive Showcase Note
> Copy [`docs/DEMO.md`](docs/DEMO.md) into your Obsidian vault to explore every feature hands-on: all 5 visual presets side by side, wide breakout pipelines, an inline-edit write-back sandbox, CJK subgraph title auto-fit, and sequence/state diagrams.

---

## Features

### 1. Five Built-in Composable Visual Themes
Every preset is light & dark aware and composed from five independent style atoms (`Palette`, `Geometry`, `Canvas`, `Typography`, `Motion`) that you can also mix and match in settings:

| Preset | Canvas & Geometry | Signature Visual Traits |
| --- | --- | --- |
| **Editorial Warm** | Warm paper canvas (`soft-editorial`) | Dashed subgraph frames and calm semantic accents |
| **Whiteboard Flow** | Dot-matrix whiteboard (`whiteboard-airy`) | Airy rounded cards with automatic 4-color workflow connectors & capsule edge labels |
| **Sticky Note** | Soft paper canvas (`sticky-card`) | Pastel sticky cards grouped by subgraph with vivid left accent bars |
| **High Contrast** | Drafting grid (`bold-contrast`) | Solid charcoal blocks, crisp white labels, and automatic orange/emerald role styling for entry, decision, and terminal nodes |
| **Signal Dark** | Obsidian dot-matrix (`obsidian-sharp`) | Sharp `0px` hairline frames and electric cobalt signal paths |

**Editorial Warm**
![Editorial Warm Theme](docs/assets/theme-editorial-warm.png)

**Whiteboard Flow**
![Whiteboard Flow Theme](docs/assets/theme-whiteboard-flow.png)

**Sticky Note**
![Sticky Note Theme](docs/assets/theme-sticky-note.png)

**High Contrast**
![High Contrast Theme](docs/assets/theme-high-contrast.png)

**Signal Dark**
![Signal Dark Theme](docs/assets/theme-signal-dark.png)

### 2. Breakout Viewport & Interactive Fullscreen
- Centers wide diagrams beyond narrow **Readable line length** note columns up to a configurable max width (`maxWidthPx`, default `1120px`), with `minHeightPx` and `minScale` guards so labels stay legible.
- Subtle horizontal overflow cues, drag-to-pan, opt-in mouse wheel zoom (`Ctrl/Cmd + Wheel` or toolbar wheel toggle), fit-to-width, and a distraction-free **Fullscreen** interactive workspace.
- Works across Reading View and Live Preview, and persists per-diagram zoom, pan, preset, and motion overrides across re-renders.

### 3. Flowing Edge Animation & 1-Hop Topology Focus
- Smooth, in-place toggleable dashed flow lines across connectors without resetting zoom or pan state.
- **Click any node or subgraph title** to lock 1-hop upstream/downstream/bidirectional highlighting and open the collision-aware floating action bar (toggle center mode, edit, copy label, close); hover nodes or edges for calm relationship previews.
- Optional global **Focus center mode** to keep newly selected elements smoothly centered.
- Automatic top-left **3-stage cluster title placement**: single-line fit, subtle shrink/tracking tightening, and CJK/word-aware 2-line wrap with clean ellipsis fallback (hover reveals full title).

### 4. Inline Label Editing with Safe Markdown Write-Back
- **Double-click** flowchart nodes, subgraph titles, or edge labels (or press `E` / `Enter` on a selected node) to edit labels inline.
- Supports multi-line labels (`Shift+Enter` for newline, `Enter` to save, `Esc` to cancel) and safely writes changes back to the enclosing Markdown fenced code block while preserving indentation, quotes, and persisted viewport state.

![X-Mermaid Inline Label Editing and Hover Toolbar](docs/assets/inline-edit.png)

### 5. Beyond Flowcharts
- Visual themes, canvas patterns, breakout centering, pan/zoom, flowing edge animation, and fullscreen preview also enhance `sequenceDiagram`, `stateDiagram-v2`, and other Mermaid diagram types.

---

## Usage & Shortcuts

Hover over any diagram to reveal the top-right toolbar: switch presets, toggle flowing edges, toggle global focus center mode, zoom (`-` / `%` / `+`), fit width, toggle wheel zoom, or open fullscreen preview.

| Context | Shortcut | Action |
| --- | --- | --- |
| **Diagram** | `Click` node / subgraph title | Lock 1-hop related highlight & open floating action bar |
| **Diagram** | `Double-click` node / subgraph / edge label | Edit text inline (`Enter` to save, `Shift+Enter` for newline, `Esc` to cancel) |
| **Selected Node** | `E` or `Enter` | Edit selected node inline |
| **Selected Node** | `↑` `↓` `←` `→` | Traverse upstream / downstream neighbors |
| **Selected / Modal** | `Esc` | Clear selection, or exit fullscreen |
| **Fullscreen** | `+` / `-` | Zoom in / out |
| **Fullscreen** | `0` | Reset zoom to `100%` |
| **Fullscreen** | `F` or double-click background | Fit diagram to stage |

---

## Custom JSON Presets

In **Settings → X-Mermaid → Custom presets JSON**, add an array of preset objects supporting `extends`, atom IDs (`palette`, `geometry`, `canvas`, `typography`, `motion`), and token `overrides`:

```json
[
  {
    "id": "warm-dots",
    "name": "Warm Dots",
    "extends": "editorial-warm",
    "canvas": "subtle-dots",
    "overrides": {
      "geometry": { "nodeRadius": 12 }
    }
  }
]
```

---

## Installation

### From Obsidian Community Plugins
1. Open **Settings → Community plugins** in Obsidian.
2. Disable Restricted Mode if needed, then select **Browse**.
3. Search for **X-Mermaid**, click **Install**, and enable it.

### Manual Installation
1. Download `main.js`, `manifest.json`, and `styles.css` from the latest [GitHub Release](https://github.com/simplecyon/x-mermaid/releases).
2. Copy them into `<your-vault>/.obsidian/plugins/x-mermaid/`.
3. Reload Obsidian and enable **X-Mermaid** in **Settings → Community plugins**.

---

## Development & Local Testing

```bash
npm install
npm run typecheck
npm run build
npm test
```

Link the build into a local Obsidian vault for testing:

```bash
chmod +x scripts/link-to-vault.sh
./scripts/link-to-vault.sh /path/to/vault/.obsidian
```

## License

[MIT](LICENSE) © 2026 Cyon
