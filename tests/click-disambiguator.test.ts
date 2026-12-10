import test from "node:test";
import assert from "node:assert/strict";
import { ClickDisambiguator } from "../src/plugins/interaction/click-disambiguator.ts";

(globalThis as unknown as { window?: typeof globalThis }).window ??= globalThis;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

test("ClickDisambiguator fires immediate ack synchronously and commits single tap after delay", async () => {
  const disambiguator = new ClickDisambiguator(25);
  const events: string[] = [];

  const result = disambiguator.registerTap("node:A", {
    onImmediateAck: () => events.push("ack:A"),
    onSingleCommit: () => events.push("commit:A"),
    onDoubleDetected: () => events.push("double:A")
  });

  assert.equal(result, "pending");
  assert.deepEqual(events, ["ack:A"]);
  assert.equal(disambiguator.isPending(), true);
  assert.equal(disambiguator.isPending("node:A"), true);
  assert.equal(disambiguator.isPending("node:B"), false);

  await wait(45);

  assert.deepEqual(events, ["ack:A", "commit:A"]);
  assert.equal(disambiguator.isPending(), false);
});

test("ClickDisambiguator cancels pending commit and emits double on fast second tap of same target", async () => {
  const disambiguator = new ClickDisambiguator(30);
  const events: string[] = [];

  const first = disambiguator.registerTap("node:A", {
    onImmediateAck: () => events.push("ack1"),
    onSingleCommit: () => events.push("commit1"),
    onDoubleDetected: () => events.push("double1")
  });
  assert.equal(first, "pending");

  await wait(8);

  const second = disambiguator.registerTap("node:A", {
    onImmediateAck: () => events.push("ack2"),
    onSingleCommit: () => events.push("commit2"),
    onDoubleDetected: () => events.push("double2")
  });
  assert.equal(second, "double");
  assert.equal(disambiguator.isPending(), false);
  assert.deepEqual(events, ["ack1", "double2"]);

  await wait(45);
  assert.deepEqual(events, ["ack1", "double2"]);
});

test("ClickDisambiguator cancels earlier target when tapping a different target quickly", async () => {
  const disambiguator = new ClickDisambiguator(25);
  const events: string[] = [];

  disambiguator.registerTap("node:A", {
    onImmediateAck: () => events.push("ack:A"),
    onSingleCommit: () => events.push("commit:A")
  });

  await wait(5);

  disambiguator.registerTap("node:B", {
    onImmediateAck: () => events.push("ack:B"),
    onSingleCommit: () => events.push("commit:B")
  });

  assert.equal(disambiguator.isPending("node:A"), false);
  assert.equal(disambiguator.isPending("node:B"), true);

  await wait(45);
  assert.deepEqual(events, ["ack:A", "ack:B", "commit:B"]);
  assert.equal(disambiguator.isPending(), false);
});

test("ClickDisambiguator cancel and reset suppress pending commit", async () => {
  const disambiguator = new ClickDisambiguator(25);
  let committed = 0;

  disambiguator.registerTap("cluster:sub1", {
    onSingleCommit: () => {
      committed += 1;
    }
  });
  assert.equal(disambiguator.isPending("cluster:sub1"), true);
  disambiguator.cancel();
  assert.equal(disambiguator.isPending(), false);

  await wait(40);
  assert.equal(committed, 0);

  disambiguator.registerTap("node:C", {
    onSingleCommit: () => {
      committed += 1;
    }
  });
  assert.equal(disambiguator.isPending("node:C"), true);
  disambiguator.reset();
  assert.equal(disambiguator.isPending(), false);

  await wait(40);
  assert.equal(committed, 0);
});
