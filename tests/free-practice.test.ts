import test from "node:test";
import assert from "node:assert/strict";
import { ApiError } from "../lib/server/http";

test("free editor runs arbitrary code with bounded isolated execution and private results", async () => {
  const { createServer } = await import("node:http");
  const { mkdtemp, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = await mkdtemp(join(tmpdir(), "practice-free-test-"));
  const cwd = process.cwd();
  const old = { url: process.env.JUDGE0_URL, id: process.env.JUDGE0_PYTHON_ID };
  const server = createServer(async (req, res) => {
    res.setHeader("Content-Type", "application/json");
    if (req.method === "POST") {
      let raw = ""; for await (const chunk of req) raw += chunk;
      const body = JSON.parse(raw);
      assert.equal(body.enable_network, false);
      assert.equal(body.cpu_time_limit, 2);
      assert.equal(body.wall_time_limit, 5);
      assert.equal(body.memory_limit, 128000);
      assert.equal(body.source_code, Buffer.from("print(input())").toString("base64"));
      assert.equal(body.stdin, Buffer.from("hello\n").toString("base64"));
      assert.equal("expected_output" in body, false);
      res.end(JSON.stringify({ token: "free-run-receipt" }));
    } else {
      res.end(JSON.stringify({
        status: { id: 3, description: "Accepted" },
        stdout: Buffer.from("hello\n").toString("base64"),
        stderr: null,
        compile_output: null,
        time: "0.01",
        memory: 3000,
      }));
    }
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw Error();
  process.env.JUDGE0_URL = `http://127.0.0.1:${address.port}`;
  process.env.JUDGE0_PYTHON_ID = "71";
  process.chdir(directory);
  try {
    const { createFreePracticeRun, getFreePracticeRun } = await import("../lib/server/free-practice");
    const owner = "11111111-1111-4111-8111-111111111111";
    const run = await createFreePracticeRun(owner, { language: "python", source: "print(input())", stdin: "hello\n" });
    assert.equal(run.state, "pending");
    const completed = await getFreePracticeRun(owner, run.id);
    assert.equal(completed.state, "completed");
    assert.equal(completed.status, "Accepted");
    assert.equal(completed.stdout, "hello\n");
    assert.equal(completed.time, "0.01");
    await assert.rejects(
      getFreePracticeRun("22222222-2222-4222-8222-222222222222", run.id),
      (error: unknown) => error instanceof ApiError && error.status === 404,
    );
    await assert.rejects(
      createFreePracticeRun(owner, { language: "python", source: "x".repeat(33000), stdin: "" }),
      (error: unknown) => error instanceof ApiError && error.status === 413,
    );
  } finally {
    process.chdir(cwd);
    if (old.url === undefined) delete process.env.JUDGE0_URL; else process.env.JUDGE0_URL = old.url;
    if (old.id === undefined) delete process.env.JUDGE0_PYTHON_ID; else process.env.JUDGE0_PYTHON_ID = old.id;
    await new Promise<void>(resolve => server.close(() => resolve()));
    await rm(directory, { recursive: true, force: true });
  }
});
