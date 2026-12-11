import test from "node:test";
import assert from "node:assert/strict";
import { runnerToken } from "../src/config.mjs";

test("server fails closed when the runner bearer token is missing", () => {
  assert.throws(
    () => runnerToken({ PROJECT_RUNNER_TOKEN: "" }),
    /PROJECT_RUNNER_TOKEN must contain at least 32 characters/,
  );
  assert.equal(runnerToken({ PROJECT_RUNNER_TOKEN: "a".repeat(32) }), "a".repeat(32));
});
