import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ReviewStore, stableResultKey } from "../src/store.js";

 test("deduplicates results independent of object key order and persists review state", async () => {
  const directory = await mkdtemp(join(tmpdir(), "optareach-monitor-"));
  try {
    const path = join(directory, "queue.json");
    const store = new ReviewStore(path);
    const first = { title: "Question", detail: { b: 2, a: 1 } };
    const reordered = { detail: { a: 1, b: 2 }, title: "Question" };
    assert.equal(stableResultKey(first), stableResultKey(reordered));
    const initial = await store.addResults([first, reordered, { title: "Another" }]);
    assert.equal(initial.added, 2);
    assert.equal(initial.items.length, 2);
    const key = initial.items[0]!.key;
    await store.setState(key.slice(0, 12), "reviewed");
    const reloaded = new ReviewStore(path);
    const items = await reloaded.list();
    assert.equal(items[0]!.state, "reviewed");
    assert.equal((await reloaded.addResults([first])).added, 0);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("reports an empty local queue before any polling", async () => {
  const directory = await mkdtemp(join(tmpdir(), "optareach-monitor-"));
  try {
    assert.deepEqual(await new ReviewStore(join(directory, "queue.json")).list(), []);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
