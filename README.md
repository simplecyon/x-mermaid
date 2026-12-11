# X-Mermaid

An Obsidian plugin for Mermaid diagrams that combines composable visual themes, centered readable-width breakout with pan/zoom and fullscreen preview, flowing edge motion, click-to-highlight topology, and inline label editing with Markdown write-back. Supports English and Simplified Chinese UI (`Auto`, `English`, `简体中文`).

## Features

- **5 Built-in Composable Visual Themes** (light & dark aware) + mix-and-match style atoms (`Palette`, `Geometry`, `Canvas`, `Typography`, `Motion`):
  - `Editorial Warm` — warm paper canvas with dashed subgraphs and semantic accents
  - `Whiteboard Flow` — airy rounded cards on a dot-matrix whiteboard with colorful workflow connectors
  - `Sticky Note` — pastel sticky cards grouped by subgraph with vivid left accent bars
  - `High Contrast` — warm cream grid with solid charcoal blocks and high-visibility orange triggers
  - `Signal Dark` — obsidian dot-matrix canvas with crisp hairline frames and electric cobalt signal paths
- **Breakout Viewport & Interactive Fullscreen**:
  - Centers wide diagrams beyond narrow note columns up to a configurable max width, with minimum height and minimum scale protection
  - Drag-to-pan, opt-in mouse wheel zoom (`Ctrl/Cmd + Wheel` or toolbar wheel toggle), fit-to-width, and a distraction-free fullscreen interactive workspace
- **Flowing Edge Animation**:
  - Smooth, in-place toggleable dashed flow lines across connectors without resetting zoom or pan state
- **Topology Interactions & Subgraph Layout**:
  - Click any node or subgraph title to lock highlight on connected nodes and edges; hover nodes or edges for calm 1-hop relationship previews
  - Optional global **Focus center mode** to keep newly selected elements centered
  - Automatic top-left cluster title placement with progressive shrink, 2-line CJK/word-aware wrap, and clean ellipsis fallback to prevent border overflow
- **Inline Label Editing**:
  - Double-click flowchart nodes, subgraph titles, or edge labels (or press `E` / `Enter` on a selected node) to edit labels inline and safely write changes back to the enclosing Markdown fenced code block

## Installation

### From Obsidian Community Plugins
1. Open **Settings → Community plugins** in Obsidian.
2. Disable Restricted Mode if needed, then select **Browse**.
3. Search for **X-Mermaid**, click **Install**, and enable it.

### Manual Installation
1. Download `main.js`, `manifest.json`, and `styles.css` from the latest [GitHub Release](https://github.com/simplecyon/x-mermaid/releases).
2. Copy them into `<your-vault>/.obsidian/plugins/x-mermaid/`.
3. Reload Obsidian and enable **X-Mermaid** in **Settings → Community plugins**.

## Usage & Shortcuts

- **Toolbar (top-right on diagram hover)**: switch visual presets, toggle flowing edges, toggle global focus center mode, zoom (`-` / `%` / `+`), fit width, toggle wheel zoom, or open fullscreen preview.
- **Click node / subgraph title**: lock 1-hop related highlight and open the floating action bar (toggle center mode, edit, copy label, close).
- **Double-click node / subgraph title / edge label**: edit text inline (`Enter` to save, `Shift+Enter` for newline, `Esc` to cancel).
- **Selected node shortcuts**: `E` / `Enter` to edit, `Arrow` keys to traverse upstream/downstream neighbors, `Esc` to clear selection.
- **Fullscreen shortcuts**: `+` / `-` to zoom, `0` to reset to `100%`, `F` or double-click background to fit, `Esc` to clear selection or exit fullscreen.

## Custom JSON Presets

In **Settings → X-Mermaid → Custom presets JSON**, add an array of preset objects supporting `extends`, atom IDs, and token overrides:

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
