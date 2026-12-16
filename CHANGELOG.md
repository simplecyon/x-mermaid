# Changelog

All notable user-facing changes to **X-Mermaid** are documented in this file. Tag-triggered GitHub Releases automatically publish the matching version section below.

## [0.2.0] - 2026-12-15

### New Features
- **Automatic Signal Dark in Dark Mode**: Diagrams now switch to **Signal Dark** automatically whenever Obsidian is in dark mode (enabled by default and configurable in Settings), while still respecting per-diagram theme overrides.
- **12 Diagram Types & Adaptive Toolbar**: Expanded full 5-theme support and breakout/fullscreen viewing across all 12 Mermaid diagram types (`flowchart`, `sequence`, `state`, `class`, `er`, `mindmap`, `gantt`, `pie`, `gitGraph`, `journey`, `timeline`, and `quadrant`). Toolbars and fullscreen controls now adapt automatically so Flow, Focus, and Inline Edit only appear where supported.
- **Direct Horizontal Scroll for Wide Diagrams**: Scroll horizontally with a trackpad, horizontal mouse wheel, or `Shift + Wheel` inside wide diagrams without needing to drag first or interrupting normal vertical note scrolling.
- **Showcase README, Demo Note & Roadmap**: Added a visual README showcase, an interactive vault demo note (`docs/DEMO.md`), and a multi-diagram capability roadmap (`docs/ROADMAP.md`).

### Improvements
- **Full Obsidian 1.15+ Compatibility**: Updated theme colors, surfaces, borders, and dark/light contrast across Obsidian's modern Mermaid/Pele renderer so every preset renders clearly without theme variable conflicts.
- **Sequence Diagram Polish**: Upgraded vertical lifelines, 5-theme participant and note styling, message-only flow animation (without animating lifelines), and high-contrast autonumber badges.
- **Cross-Theme Readability Across Chart Types**: Tuned contrast and typography across all 5 presets (Light and Dark) for Gantt charts, Quadrant charts, Pie charts, Git graphs, User Journeys, Mindmaps, and Timelines, plus tighter letter spacing in Signal Dark so labels fit cleanly inside boxes.

### Bug Fixes
- Fixed an issue where switching themes could cause Git Graphs to flip into a vertical layout or move Pie Chart legends underneath the chart.
- Fixed an issue where hovering over a connector turned animated dashed lines into solid lines.
- Fixed low-contrast white text on translucent secondary cards in Mindmap and Timeline diagrams under the High Contrast light theme.
- Fixed clipped/overflowing text in Signal Dark and low-contrast grid/connector lines in User Journey diagrams.

## [0.1.3] - 2026-12-11

### Bug Fixes
- Improved Obsidian compatibility using `instanceOf(Element)` checks and safe `getLanguage()` / `moment` locale fallback.

## [0.1.2] - 2026-12-11

### New Features
- Added English and Simplified Chinese localization (`Auto`, `English`, `简体中文`) across toolbars, notices, and settings.

### Bug Fixes
- Polished Signal Dark toolbar/UI chrome, improved breakout and zoom centering accuracy, and resolved Obsidian review lint issues.

## [0.1.1] - 2026-12-10

### Improvements
- Resolved Obsidian plugin review lint warnings and added provenance-attested GitHub Release workflow.

## [0.1.0] - 2026-12-10

### New Features
- Initial public release of X-Mermaid featuring 5 composable visual presets, breakout viewport & fullscreen preview, flowing edge animation, 1-hop relationship focus, and inline Markdown write-back editing.
