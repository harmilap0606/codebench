import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PRACTICE_RETENTION_MS } from "../lib/practice-policy";
import { practiceExclusive } from "../lib/server/practice-access";
import { ApiError } from "../lib/server/http";

test("practice adds no persistent usage quotas", async () => {
  const access = await readFile("lib/server/practice-access.ts", "utf8");
  assert.match(access, /requireApiUser\(req\)/);
  assert.doesNotMatch(access, /AuthRateLimit|\$transaction|\$queryRaw|429/);
  assert.equal(PRACTICE_RETENTION_MS, 7 * 86400000);
});

test("practice operation gate rejects overlapping writes and releases after failure", async () => {
  let release!: () => void;
  const pending = practiceExclusive("test-owner", () => new Promise<void>(resolve => { release = resolve; }));
  await assert.rejects(practiceExclusive("test-owner", async () => true), (e: unknown) => e instanceof ApiError && e.status === 409);
  assert.equal(await practiceExclusive("different-owner", async () => 3), 3);
  release(); await pending;
  await assert.rejects(practiceExclusive("test-owner", async () => { throw new Error("failure"); }));
  assert.equal(await practiceExclusive("test-owner", async () => 7), 7);
});

test("every public practice API requires account identity, not caller demo cookie", async () => {
  for (const path of ["workspace/route.ts", "practice/editor/route.ts", "practice/runs/route.ts", "practice/runs/[id]/route.ts", "draft/route.ts", "evaluations/route.ts", "evaluations/[id]/route.ts"]) {
    const source = await readFile(`app/api/${path}`, "utf8");
    assert.match(source, /await practiceOwner\((?:req|request),/);
    assert.doesNotMatch(source, /rl_demo|session\(req\)/);
  }
  const page = await readFile("app/practice/page.tsx", "utf8");
  assert.match(page, /await requirePageUser\(\)/);
  assert.match(page, /Interview practice is coming soon/);
  const editorPage = await readFile("app/practice/workspace/page.tsx", "utf8");
  assert.match(editorPage, /await requirePageUser\(\)/);
  const dashboardComponent = await readFile("components/candidate-v2/dashboard.tsx", "utf8");
  assert.match(dashboardComponent, /href="\/practice\/workspace"/);
  for (const path of ["draft", "evaluations"]) {
    const source = await readFile(`app/api/${path}/route.ts`, "utf8");
    assert.match(source, /mutationGuard\(req\)/);
  }
  assert.match(await readFile("app/api/practice/runs/route.ts", "utf8"), /mutationGuard\(request\)/);
});

test("practice uses account identity, isolated storage and private grading", async () => {
  const access = await readFile("lib/server/practice-access.ts", "utf8");
  assert.match(access, /requireApiUser\(req\)/);
  const service = await readFile("lib/server/evaluations.ts", "utf8");
  assert.match(service, /record\.owner !== owner/);
  assert.match(service, /practice-v1-/);
  assert.match(service, /slice\(0, 20\)/);
  assert.match(service, /Buffer\.byteLength/);
  assert.match(service, /createReferenceExecution/);
  assert.match(service, /pollCandidateExecution/);
  assert.match(service, /grade\(r, selected\[i\], i\)/);
  assert.doesNotMatch(service, /createBatch|rl_demo/);
});

test("practice mock execution preserves ownership and hidden privacy without affecting assessments", async () => {
  const { createServer } = await import("node:http");
  const { mkdtemp, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = await mkdtemp(join(tmpdir(), "practice-test-"));
  const cwd = process.cwd();
  const old = { url: process.env.JUDGE0_URL, id: process.env.JUDGE0_PYTHON_ID };
  const receipts = new Map<string, string>();
  const server = createServer(async (req, res) => {
    res.setHeader("Content-Type", "application/json");
    if (req.method === "POST") {
      let raw = ""; for await (const chunk of req) raw += chunk;
      const body = JSON.parse(raw);
      assert.equal(body.enable_network, false);
      assert.equal(body.cpu_time_limit, 2);
      assert.equal(body.wall_time_limit, 5);
      assert.equal(body.memory_limit, 128000);
      assert.equal("expected_output" in body, false);
      const values = Buffer.from(body.stdin, "base64").toString().trim().split(/\s+/).map(Number);
      const token = "receipt-" + receipts.size;
      receipts.set(token, String(values[0] + values[1]) + "\n");
      res.end(JSON.stringify({ token }));
    } else {
      const token = new URL(req.url!, "http://test").pathname.split("/").pop()!;
      res.end(JSON.stringify({ status: { id: 3, description: "Accepted" }, stdout: Buffer.from(receipts.get(token)!).toString("base64"), time: "0.01", memory: 3000 }));
    }
  });
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  const address = server.address(); if (!address || typeof address === "string") throw Error();
  process.env.JUDGE0_URL = `http://127.0.0.1:${address.port}`;
  process.env.JUDGE0_PYTHON_ID = "71";
  process.chdir(directory);
  const { create, get, history } = await import("../lib/server/evaluations");
  const owner = "11111111-1111-4111-8111-111111111111";
  try {
    const run = await create(owner, "python", "synthetic code", "submit");
    assert.equal(receipts.size, 6);
    await assert.rejects(create(owner, "python", "synthetic code", "run"), (e: unknown) => e instanceof ApiError && e.status === 409);
    await assert.rejects(get("22222222-2222-4222-8222-222222222222", run.id), (e: unknown) => e instanceof ApiError && e.status === 404);
    const result = await get(owner, run.id);
    assert.equal(result.state, "completed"); assert.equal(result.passed, 6);
    for (const c of result.cases.slice(2)) {
      assert.equal(c.input, undefined); assert.equal(c.actual, undefined); assert.equal(c.expected, undefined);
    }
    assert.equal((await history(owner)).length, 1);
    await assert.rejects(create(owner, "python", "é".repeat(17000), "run"), (e: unknown) => e instanceof ApiError && e.status === 413);
  } finally {
    process.chdir(cwd);
    if (old.url === undefined) delete process.env.JUDGE0_URL; else process.env.JUDGE0_URL = old.url;
    if (old.id === undefined) delete process.env.JUDGE0_PYTHON_ID; else process.env.JUDGE0_PYTHON_ID = old.id;
    await new Promise<void>(r => server.close(() => r())); await rm(directory, { recursive: true, force: true });
  }
});
