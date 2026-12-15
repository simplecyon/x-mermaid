# X-Mermaid Multi-Diagram Capability Roadmap

## Guiding Principle: Capability-Driven Design

Not every Mermaid diagram shares the same mental model. Rather than forcing flowchart-only controls (flowing edge animation, topology focus, inline popover editing) onto charts where they add noise or fail silently, X-Mermaid models diagram enhancement around **4 reading paradigms** and a central `getDiagramCapabilities(diagramType)` capability matrix:

1. **Relationship / Topology** (`flowchart`, `stateDiagram-v2`, `classDiagram`, `erDiagram`)
   - *Core friction*: crossing connectors make it hard to trace upstream/downstream dependencies.
   - *Design fit*: 1-hop relationship isolation. Flow motion fits `flowchart` and `state` (directed transitions), while `class` and `er` represent static schemas and keep lines calm/static.
2. **Temporal / Sequential** (`sequenceDiagram`, `gantt`, `gitGraph`, `timeline`)
   - *Core friction*: long vertical scrolls lose participant context; wide timelines clip inside narrow columns.
   - *Design fit*: Sequence benefits from flowing messages, participant/message focus, and `↑/↓` step-through; Gantt/GitGraph/Timeline prioritize clean breakout, pan/zoom, and semantic coloring without edge motion.
3. **Hierarchy / Tree** (`mindmap`)
   - *Core friction*: wide trees collapse inside 700px note columns and lose branch hierarchy.
   - *Design fit*: Branch-aware 5-theme styling, ancestor + subtree focus, and simple indent-safe inline editing — no edge flow motion.
4. **Data / Matrix** (`pie`, `quadrantChart`, `journey`)
   - *Core friction*: default Mermaid palettes clash with dark/custom Obsidian themes and small text blurs.
   - *Design fit*: Full 5-theme Light/Dark color harmony, breakout viewport, and fullscreen — hide flow/focus/edit buttons cleanly.

---

## Capability Matrix

| Diagram Type | 5 Themes + Breakout + Fullscreen | Flowing Edge Motion | Focus Interaction | Inline Markdown Write-Back |
| --- | :---: | :---: | --- | --- |
| `flowchart` | P0 (Shipped) | P0 (Shipped) | P0 (1-hop + cluster) | P0 (Nodes / clusters / edges) |
| `sequence` | P0 (Shipped) | P0 (Messages only) | P1 (Participant + `↑/↓` step) | P1 (Participant / message / note) |
| `state` | P0 | P0 (Transitions) | P1 (1-hop state transitions) | P1 (State label / transition) |
| `class` | P0 | — (Static) | P1 (1-hop related classes) | — (Class name / relation only if needed) |
| `er` | P0 | — (Static) | P1 (1-hop FK/PK entities) | — |
| `mindmap` | P0 | — (Static) | P2 (Ancestor + subtree) | P2 (Indent-safe node text) |
| `gantt` | P0 | — (Static) | P2 (`after` dependency chain) | — |
| `gitGraph` | P0 | — (Static) | P2 (Branch / commit trace) | — |
| `pie` | P0 | — (Static) | — | — |
| `journey` | P0 | — (Static) | — | — |
| `timeline` | P0 | — (Static) | — | — |
| `quadrant` | P0 | — (Static) | — | — |

---

## Phased Delivery Plan

### P0 — Capability-Driven Toolbar & Universal 5-Theme Parity *(Implemented)*
- [x] Expand `DiagramType` and `NativeMermaidAdapter.detectDiagramType()` for all 12 Mermaid types (`flowchart`, `sequence`, `state`, `class`, `er`, `mindmap`, `gantt`, `pie`, `gitGraph`, `journey`, `timeline`, `quadrant`).
- [x] Introduce `getDiagramCapabilities(diagramType)` in `src/core/capabilities.ts`.
- [x] Adapt both the inline hover toolbar and `FullscreenDiagramModal` bottom dock so Flow and Focus Center buttons only appear where supported; suppress misleading editable cursors and double-click notices on non-editable diagram types.
- [x] Add Light/Dark + 5-preset CSS parity in `styles.css` for `state`, `class`, `er`, `mindmap`, `gantt`, `pie`, `gitGraph`, `journey`, `timeline`, and `quadrant`, while guarding static diagrams from accidental dash-flow animation.

### P1 — High-ROI Interactive Upgrades *(Next)*
- [ ] **Sequence Diagram Interaction & Editing**:
  - Click a participant to isolate its lifeline + incoming/outgoing messages.
  - Click a message to highlight sender/receiver and step chronologically with `↑` / `↓`.
  - Inline edit participant aliases, message labels, and notes with Markdown write-back.
- [ ] **State Diagram (`stateDiagram-v2`) Topology & Editing**:
  - Reuse `graph-topology` / `InteractionPlugin` for 1-hop state & composite-state focus.
  - Add `StateDialect` for inline editing of state descriptions and transition labels.
- [ ] **Class & ER 1-Hop Relationship Focus**:
  - Click a class box or ER entity table to highlight 1-hop connected classes/entities and dim unrelated relations (no flow motion, no member-row popover).

### P2 — Specialized Polish *(Later)*
- [ ] **Mindmap Subtree Focus & Indent-Safe Editing**: ancestor + descendant branch isolation, keyboard parent/child/sibling traversal, and double-click text write-back.
- [ ] **Gantt Dependency Highlight & Date Tooltip**: click a task bar to highlight `after` dependencies and inspect dates.
- [ ] **Sequence Sticky Participant Header**: keep participant cards pinned at the top edge when panning/scrolling tall sequences.
- [ ] **GitGraph Branch Highlight & Pie/Quadrant Quick Copy**: click to trace a branch or copy commit IDs / data values.
