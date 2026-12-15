# X-Mermaid — Plugin Showcase

A live Obsidian showcase note for **X-Mermaid** (`v0.1.3`): composable visual themes, centered readable-width breakout, flowing edge motion, 1-hop topology focus, and inline Markdown write-back.

> [!tip] How to Demo & Capture in Obsidian
> - **Switch theme per diagram**: Hover the top-right corner of any diagram to reveal the floating toolbar and select a preset (`Editorial Warm`, `Whiteboard Flow`, `Sticky Note`, `High Contrast`, `Signal Dark`). Each diagram remembers its own preset.
> - **Inspect topology**: Click any node or subgraph title to lock 1-hop upstream/downstream highlighting and open the floating action bar. Use `↑ ↓ ← →` to traverse neighbors.
> - **Edit inline**: Double-click any node, subgraph title, or edge label (or press `E` / `Enter` on a selected node), edit the text, and press `Enter` to write changes straight back to this Markdown file.
> - **Pan, zoom & fullscreen**: Drag to pan, hold `Ctrl/Cmd + Wheel` (or toggle the wheel-lock button) to zoom, or click **Fullscreen** (`+` / `-` / `0` / `F` / `Esc`).

---

## 1. Flagship Overview — Breakout, Motion & 1-Hop Topology

Enable **Readable line length** in Obsidian (`Settings → Editor`) to see how X-Mermaid expands wide diagrams past the narrow text column while staying cleanly centered between these paragraphs. Click **`Assemble`** or **`ToolGate`** below to highlight upstream sources, downstream targets, and the retry loop in one click.

```mermaid
flowchart LR
  subgraph Intake["User Intake"]
    Query([User Query]) --> Parse[Intent Parser]
  end

  subgraph Retrieval["Context & Hybrid Retrieval"]
    Parse --> CacheCheck{Cache Hit?}
    CacheCheck -->|Cache Hit| Assemble[Assemble Context]
    CacheCheck -->|Miss| VectorSearch[Hybrid Search]
    VectorSearch --> Assemble
  end

  subgraph Execution["Tool Execution & Verification"]
    Assemble --> ToolGate{Tool Call Needed?}
    ToolGate -->|Invoke Tool| RunTool[Sandboxed Tool]
    RunTool --> Verify[Verify Output]
    ToolGate -->|Direct Answer| Verify
    Verify -->|Retry| Assemble
    Verify -->|Passed| Reply([Stream Response])
  end
```

Notice how the paragraph width stays comfortable to read while the diagram claims the surrounding pane width up to your configured `maxWidthPx` (default `1120px`).

---

## 2. Five Built-in Composable Visual Themes

Each built-in preset is composed from five independent atoms (`Palette`, `Geometry`, `Canvas`, `Typography`, `Motion`) and adapts automatically to Obsidian's Light and Dark modes. Pick each section's matching preset from its hover toolbar to stage all five side by side.

### 2.1 Editorial Warm
*Preset to select: `Editorial Warm` — warm archival paper canvas, dashed subgraph frames, and restrained semantic accents.*

```mermaid
flowchart LR
  subgraph Discovery["Discovery & Framing"]
    Problem([User Friction]) --> Hypothesis[Core Hypothesis]
  end

  subgraph Decision["Review Gate"]
    Hypothesis --> Gate{Evidence Sufficient?}
    Gate -->|Yes| Spec[Write PRD Spec]
    Gate -->|No| Interview[Run 3 User Interviews]
  end
```

### 2.2 Whiteboard Flow
*Preset to select: `Whiteboard Flow` — airy white cards on a dot-matrix whiteboard with automatic 4-color workflow connectors and capsule edge labels.*

```mermaid
flowchart LR
  Backlog[Triage Backlog] -->|Spec Ready| Design[Prototype UX]
  Design -->|Design QA| Flag[Feature Flag Rollout]
  Flag -->|Beta Cohort| Telemetry{Error Budget OK?}
  Telemetry -->|Healthy| GA([General Availability])
  Telemetry -->|Regression| Rollback([Instant Rollback])
```

### 2.3 Sticky Note
*Preset to select: `Sticky Note` — pastel sticky cards grouped by subgraph with vivid left accent bars and soft floating elevation.*

```mermaid
flowchart LR
  subgraph Capture["Capture"]
    WebClip[Web Highlights] --> InboxNote[Daily Inbox]
  end

  subgraph Distill["Distill"]
    InboxNote --> Atomic[Atomic Concept]
    Atomic --> Counter[Challenge Assumptions]
  end

  subgraph Connect["Connect"]
    Counter --> LinkGraph[Add Wikilinks]
    LinkGraph --> MOC[Update Domain Index]
  end

  subgraph Publish["Publish"]
    MOC --> Draft[Long-Form Draft]
    Draft --> Ship([Publish Note])
  end
```

### 2.4 High Contrast
*Preset to select: `High Contrast` — warm cream drafting grid with charcoal blocks, crisp white text, and automatic orange/emerald role styling for entry, decision, and terminal nodes.*

```mermaid
flowchart LR
  Trigger([Git Push Tag]) --> Lint[Typecheck & Lint]
  Lint --> TestSuite[Run Unit Tests]
  TestSuite --> ReleaseGate{All Checks Green?}
  ReleaseGate -->|Ship| Bundle[Build Release Assets]
  Bundle --> Live([Published to Community])
  ReleaseGate -->|Blocked| FixBuild([Fix & Re-tag])
```

### 2.5 Signal Dark
*Preset to select: `Signal Dark` — deep obsidian dot-matrix canvas, zero-radius hairline frames, and electric cobalt signal paths.*

```mermaid
flowchart LR
  subgraph Ingest["Telemetry Stream"]
    Events([Edge Events]) --> Aggregate[Window Aggregator]
  end

  subgraph Routing["Signal Router"]
    Aggregate --> Anomaly{Latency > p99?}
    Anomaly -->|Spike| Pager([Page On-Call])
    Anomaly -->|Nominal| Archive([Write Cold Store])
  end
```

---

## 3. Wide Breakout Viewport, Pan/Zoom & Fullscreen Workspace

When a horizontal architecture diagram exceeds the readable column width, X-Mermaid enforces `minHeightPx` and `minScale` readability guards instead of shrinking labels into unreadable specks. Drag inside the canvas to pan, watch the subtle left/right overflow cues, or click **Fullscreen** in the top-right toolbar.

```mermaid
flowchart LR
  Tag([Push Tag v0.1.3]) --> Checkout[Checkout Source]
  Checkout --> Install[Install Dependencies]
  Install --> Typecheck[Run tsc --noEmit]
  Typecheck --> Tests[Run 51 Unit Tests]
  Tests --> Gate{CI Checks Pass?}
  Gate -->|Pass| Build[esbuild Production Bundle]
  Build --> Attest[Generate Provenance Attestation]
  Attest --> GhRelease[Publish GitHub Release]
  GhRelease --> Community([Submit Obsidian Plugin Update])
  Gate -->|Fail| Triage([Inspect Failure Logs])
```

Even at 10+ stages left-to-right, node labels stay crisp at readable scale and you can press `F` in fullscreen to fit the entire pipeline at once.

---

## 4. Inline Label Editing & Markdown Write-Back Sandbox

Use this diagram to test live Markdown write-back without touching the showcase diagrams above:

1. **Double-click** any node, the subgraph title (`Draft Stage — Double-Click Me`), or either edge label (`Draft Label`, `Needs Review`).
2. Edit the text (use `Shift+Enter` for multi-line labels) and press **`Enter`** to save.
3. Switch to Source Mode or check this file's Markdown — only the targeted label updates while indentation, shapes, and viewport zoom/pan state are preserved.

```mermaid
flowchart LR
  subgraph Sandbox["Draft Stage — Double-Click Me"]
    StartNode([Start Here]) -->|Draft Label| ReviewGate{Ready to Ship?}
    ReviewGate -->|Needs Review| EditMe[Double-Click Node]
    ReviewGate -->|Approved| FinalNode([Shipped])
  end
```

---

## 5. CJK & Long Subgraph Title Auto-Fit

Long subgraph titles in Mermaid often overflow or collide with child nodes. X-Mermaid places cluster labels top-left and runs a 3-stage layout pass: full single-line placement, subtle shrink/tracking tightening, and CJK/word-aware 2-line wrap with clean ellipsis fallback (hovering always reveals the full title).

```mermaid
flowchart LR
  subgraph Short["输入路由"]
    InNode([用户提问]) --> Clean[清洗与意图识别]
  end

  subgraph Medium["混合检索与重排模块"]
    Clean --> Search[向量 + 关键词检索]
  end

  subgraph LongTitle["上下文编排与多源知识检索流水线（CJK Auto-Wrap & Overflow Guard）"]
    Search --> Rerank[交叉编码器重排]
    Rerank --> OutNode([返回高置信上下文])
  end
```

---

## 6. Beyond Flowcharts — Multi-Diagram Test Suite

Visual themes, canvas patterns, breakout centering, pan/zoom, flowing edge animation, and fullscreen preview also work across non-flowchart Mermaid diagram types.

### Sequence Diagram
```mermaid
sequenceDiagram
  autonumber
  participant Obsidian as Obsidian Renderer
  participant Host as HostManager
  participant Pipe as DiagramPipeline
  participant Plugins as Theme / Motion / Viewport

  Obsidian->>+Host: Render .mermaid SVG
  Host->>+Pipe: mount(DiagramContext)
  Pipe->>Plugins: onTransform() → CSS vars & lifelines
  Pipe->>Plugins: onLayout() → Breakout & pan/zoom
  Pipe-->>-Host: Ready
  Host-->>-Obsidian: Enhanced diagram mounted
  Note over Host,Plugins: Persists per-block zoom, pan & preset

  alt Inline Edit Write-Back
    Obsidian->>+Host: Double-click label & commit
    Host-->>-Obsidian: Write back Markdown & migrate state
  else Theme / Motion Switch
    Obsidian->>+Pipe: requestRefresh()
    Pipe-->>-Obsidian: Re-style without losing pan/zoom
  end
```

### State Diagram
```mermaid
stateDiagram-v2
  [*] --> Idle
  Idle --> Focused: Click node or cluster
  Idle --> Panning: Drag canvas
  Idle --> InlineEditing: Double-click label
  Idle --> Fullscreen: Click fullscreen
  Focused --> InlineEditing: Press E / Enter
  Focused --> Idle: Press Esc
  InlineEditing --> Idle: Enter (save) or Esc (cancel)
  Fullscreen --> Idle: Press Esc
```

### Class Diagram
```mermaid
classDiagram
  class DiagramPipeline {
    +mount(ctx) void
    +refresh(ctx) void
    +destroy(ctx) void
  }
  class DiagramPlugin {
    <<interface>>
    +string id
    +onTransform(ctx) void
    +onLayout(ctx) void
    +onInteract(ctx) void
  }
  class ThemePlugin {
    -StyleRegistry registry
    +onTransform(ctx) void
  }
  class MotionPlugin {
    +onTransform(ctx) void
  }
  class ViewportPlugin {
    +onLayout(ctx) void
    +onInteract(ctx) void
  }
  class StyleRegistry {
    +resolve(presetId, mode) ResolvedStyle
    +toCssVariables(style) Record
  }

  DiagramPipeline *-- DiagramPlugin
  DiagramPlugin <|.. ThemePlugin
  DiagramPlugin <|.. MotionPlugin
  DiagramPlugin <|.. ViewportPlugin
  ThemePlugin --> StyleRegistry
```

### Entity-Relationship Diagram
```mermaid
erDiagram
  VAULT ||--o{ NOTE : contains
  NOTE ||--o{ DIAGRAM_BLOCK : embeds
  DIAGRAM_BLOCK ||--o| VIEWPORT_STATE : persists
  THEME_PRESET ||--|{ STYLE_ATOM : composes
  DIAGRAM_BLOCK }o--|| THEME_PRESET : styled_by

  NOTE {
    string path PK
    string viewMode
  }
  DIAGRAM_BLOCK {
    string key PK
    string diagramType
    string sourceHash
  }
  VIEWPORT_STATE {
    float zoom
    float panX
    float panY
  }
  THEME_PRESET {
    string id PK
    string name
    string extendsId
  }
```

### Mindmap
```mermaid
mindmap
  root((X-Mermaid))
    Visual Themes
      Editorial Warm
      Whiteboard Flow
      Sticky Note
      High Contrast
      Signal Dark
    Viewport
      Readable Breakout
      Drag to Pan
      Wheel Zoom Toggle
      Fullscreen Workspace
    Interactions
      1-Hop Focus
      Hover Trace
      Keyboard Traversal
    Inline Edit
      Node Labels
      Subgraph Titles
      Edge Labels
    Customization
      Style Atoms
      Custom JSON Presets
```

### Gantt Chart
```mermaid
gantt
  title X-Mermaid Release Roadmap
  dateFormat  YYYY-MM-DD
  axisFormat  %m/%d

  section Core Architecture
  Plugin pipeline & HostManager      :done,    core, 2026-11-01, 7d
  State persistence & LRU store      :done,    store, after core, 4d

  section Themes & Layout
  5 composable presets & atoms       :done,    themes, after store, 6d
  Breakout viewport & fullscreen     :done,    vp, after themes, 5d
  CJK 3-stage cluster title fit      :done,    cjk, after vp, 4d

  section Multi-Diagram Polish
  Sequence lifelines & 5-theme pass  :active,  seq, after cjk, 4d
  Additional diagram type showcase   :         multi, after seq, 3d
```

### Pie Chart
```mermaid
pie showData
  title Mermaid Diagram Types in Knowledge Vaults
  "Flowchart" : 42
  "Sequence" : 22
  "Class & ER" : 14
  "State" : 12
  "Mindmap & Gantt" : 10
```

### Git Graph
```mermaid
gitGraph
  commit id: "v0.1.0 core"
  commit id: "themes & breakout"
  branch feat-sequence
  checkout feat-sequence
  commit id: "preserve pele vars"
  commit id: "sequence themes & motion"
  checkout main
  merge feat-sequence tag: "v0.1.3"
  commit id: "multi-diagram demo"
```

### User Journey
```mermaid
journey
  title Reading a Wide Architecture Diagram in Obsidian
  section Before X-Mermaid
    Open note with wide flowchart: 3: Reader
    Squint at tiny squeezed labels: 1: Reader
    Zoom whole app or edit blindly: 2: Reader
  section With X-Mermaid
    Diagram breaks out & centers: 5: Reader
    Click node for 1-hop neighbors: 5: Reader
    Double-click typo to fix inline: 5: Reader
```

### Timeline
```mermaid
timeline
  title X-Mermaid Release Milestones
  v0.1.0 : Initial Public Release : 5 Composable Presets : Breakout & Inline Edit
  v0.1.1 : Release Workflow Attestation : Obsidian Review Fixes
  v0.1.2 : Signal Dark Chrome Polish : EN / ZH Localization
  v0.1.3 : Pele Instance Guard : Sequence Lifelines & Theme Support
```

### Quadrant Chart
```mermaid
quadrantChart
  title Diagram Clarity vs Authoring Speed
  x-axis Slower to Author --> Faster to Author
  y-axis Low Visual Structure --> High Visual Structure
  quadrant-1 High Value Sweet Spot
  quadrant-2 Deep Architecture
  quadrant-3 Quick Scratchpad
  quadrant-4 Lightweight Outline
  Flowchart: [0.76, 0.88]
  Sequence: [0.68, 0.82]
  Class & ER: [0.38, 0.78]
  Mindmap: [0.85, 0.64]
  Gantt: [0.46, 0.56]
  Raw ASCII: [0.58, 0.22]
```

---

## 7. Custom JSON Preset & Keyboard Shortcuts

Paste this snippet into **Settings → X-Mermaid → Custom presets JSON** to extend a built-in theme with custom atom combinations and token overrides:

```json
[
  {
    "id": "warm-dots",
    "name": "Warm Dots",
    "extends": "editorial-warm",
    "canvas": "subtle-dots",
    "overrides": {
      "geometry": {
        "nodeRadius": 12
      }
    }
  }
]
```

| Context | Shortcut | Action |
| --- | --- | --- |
| **Diagram** | `Click` node / cluster title | Lock 1-hop highlight & open floating action bar |
| **Diagram** | `Double-click` node / cluster / edge label | Open inline label editor (`Enter` save, `Shift+Enter` newline) |
| **Selected Node** | `E` or `Enter` | Edit selected node label inline |
| **Selected Node** | `↑` `↓` `←` `→` | Traverse upstream / downstream neighbors |
| **Selected / Modal** | `Esc` | Clear selection, or exit fullscreen |
| **Fullscreen** | `+` / `-` / `0` / `F` | Zoom in/out, reset `100%`, fit diagram to stage |
