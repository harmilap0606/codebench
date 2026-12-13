import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { runnerToken } from "../src/config.mjs";

const serverPath = fileURLToPath(new URL("../src/server.mjs", import.meta.url));

test("reports an invalid runner token before starting server dependencies", () => {
  const result = spawnSync(process.execPath, ["--experimental-sqlite", serverPath], {
    env: { ...process.env, PROJECT_RUNNER_TOKEN: "", PROJECT_RUNNER_PROFILE_IMAGES: "{}" },
    encoding: "utf8",
    timeout: 10_000,
  });

  assert.equal(result.error, undefined);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /PROJECT_RUNNER_TOKEN must contain at least 32 characters/);
  assert.doesNotMatch(result.stderr, /ReferenceError/);
});

test("server fails closed when the runner bearer token is missing", () => {
  assert.throws(
    () => runnerToken({ PROJECT_RUNNER_TOKEN: "" }),
    /PROJECT_RUNNER_TOKEN must contain at least 32 characters/,
  );
  assert.equal(runnerToken({ PROJECT_RUNNER_TOKEN: "a".repeat(32) }), "a".repeat(32));
});
