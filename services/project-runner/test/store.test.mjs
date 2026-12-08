import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RunStore } from "../src/store.mjs";

test("persists idempotent encrypted jobs and deletes private payload at completion", async () => {
  const directory = await mkdtemp(join(tmpdir(), "codebench-runner-test-"));
  const path = join(directory, "queue.sqlite"), key = "ab".repeat(32);
  const payload = { requestId: "request-id", private: "secret-private-fixture" };
  const store = new RunStore(path, key);
  try {
    const id = store.submit("job-1", payload.requestId, payload);
    assert.equal(store.submit("job-2", payload.requestId, payload), id);
    assert.throws(() => store.submit("job-3", payload.requestId, { ...payload, private: "different" }), { message: "IDEMPOTENCY_CONFLICT" });
    assert.deepEqual(store.claim(), { id, payload });
    store.complete(id, { id, state: "COMPLETED", cases: [] });
    assert.equal(store.status(id).state, "COMPLETED");
    assert.equal(store.submit("job-4", payload.requestId, payload), id);
    store.close();
    const disk = await readFile(path);
    assert.equal(disk.includes(Buffer.from(payload.private)), false);
  } finally {
    try { store.close(); } catch {}
    await rm(directory, { recursive: true, force: true });
  }
});
