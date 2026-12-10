import assert from "node:assert/strict";
import test from "node:test";
import {
  buildDiagramPersistenceKey,
  DiagramStateStore,
  hashSource
} from "../src/core/state-store.ts";

test("hashSource and buildDiagramPersistenceKey are deterministic across line endings", () => {
  const lf = "flowchart LR\n  A[Start] --> B[End]";
  const crlf = "flowchart LR\r\n  A[Start] --> B[End]\r\n";

  assert.equal(hashSource(lf), hashSource(crlf));
  assert.equal(
    buildDiagramPersistenceKey("Notes/Test.md", lf),
    buildDiagramPersistenceKey("Notes/Test.md", crlf)
  );
  assert.notEqual(
    buildDiagramPersistenceKey("Notes/A.md", lf),
    buildDiagramPersistenceKey("Notes/B.md", lf)
  );
});

test("DiagramStateStore persists and restores overrides and viewport state across unmount/remount", () => {
  const store = new DiagramStateStore(50);
  const key = buildDiagramPersistenceKey("Notes/Arch.md", "flowchart LR\nA-->B");

  store.patch(key, {
    presetOverrideId: "whiteboard-flow",
    motionOverride: false,
    viewport: {
      zoom: 1.45,
      panX: -32,
      panY: 14,
      userAdjusted: true,
      wheelZoomActive: true
    }
  });

  const restored = store.get(key);
  assert.ok(restored);
  assert.equal(restored.presetOverrideId, "whiteboard-flow");
  assert.equal(restored.motionOverride, false);
  assert.deepEqual(restored.viewport, {
    zoom: 1.45,
    panX: -32,
    panY: 14,
    userAdjusted: true,
    wheelZoomActive: true
  });
});

test("DiagramStateStore enforces LRU eviction cap", () => {
  const store = new DiagramStateStore(10);
  for (let i = 0; i < 12; i++) {
    store.patch(`doc::${i}`, { presetOverrideId: `preset-${i}` });
  }
  assert.equal(store.size(), 10);
  assert.equal(store.get("doc::0"), undefined);
  assert.equal(store.get("doc::1"), undefined);
  assert.ok(store.get("doc::2"));
  assert.ok(store.get("doc::11"));
});

test("DiagramStateStore.migrate moves preset, motionModeOverride, and viewport state to new source hash", () => {
  const store = new DiagramStateStore(50);
  const oldKey = buildDiagramPersistenceKey("Notes/Flow.md", "flowchart LR\nA[旧文案]-->B[End]");
  const newKey = buildDiagramPersistenceKey("Notes/Flow.md", "flowchart LR\nA[新文案]-->B[End]");

  store.patch(oldKey, {
    presetOverrideId: "clean-slate",
    motionModeOverride: "all",
    viewport: {
      zoom: 1.35,
      panX: -48,
      panY: 12,
      userAdjusted: true,
      wheelZoomActive: true
    }
  });

  store.migrate(oldKey, newKey);
  assert.equal(store.get(oldKey), undefined);
  const migrated = store.get(newKey);
  assert.ok(migrated);
  assert.equal(migrated.presetOverrideId, "clean-slate");
  assert.equal(migrated.motionModeOverride, "all");
  assert.equal(migrated.viewport?.zoom, 1.35);
  assert.equal(migrated.viewport?.panX, -48);
});
