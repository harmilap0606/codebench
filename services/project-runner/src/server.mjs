import { createServer } from "node:http";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { RunStore } from "./store.mjs";
import { executeRun, requestRunnerShutdown } from "./engine.mjs";
import { validateRunnerRequest } from "./spec.mjs";
import { createTerminalSession, validateTerminalRequest, terminalSession, subscribeTerminal, writeTerminalInput, stopTerminalSession, stopAllTerminalSessions, cleanupStaleTerminalContainers } from "./terminal.mjs";

const nodeMajor = Number(process.versions.node.split(".")[0]);
if (nodeMajor < 24 || nodeMajor >= 25) throw new Error("Project runner requires Node.js 24.x.");

const profileAdapters = {
  "node20-express5-v1": ["node-http", ["node", "/opt/codebench-runner/node-http.mjs"]],
  "node20-function-v1": ["node-function", ["node", "/opt/codebench-runner/node-function.mjs"]],
  "node24-react-vite-v1": ["react-browser", ["node", "/opt/codebench-runtime/react-browser.mjs"]],
  "python312-package-v1": ["python-function", ["python3", "/opt/codebench-runner/python-function.py"]],
  "java21-maven-v1": ["java-method", ["java", "-jar", "/opt/codebench-runner/java-method.jar"]],
};
const token = process.env.PROJECT_RUNNER_TOKEN ?? "";
if (token.length < 32) throw new Er
ror("PROJECT_RUNNER_TOKEN must contain at least 32 characters.");
const configuredImages = JSON.parse(process.env.PROJECT_RUNNER_PROFILE_IMAGES ?? "{}");
const profiles = {};
for (const [id, [adapter, command]] of Object.entries(profileAdapters)) {
  const entry = configuredImages[id];
  if (!entry) continue;
  const validDigest = typeof entry.imageDigest === "string" && /^sha256:[a-f0-9]{64}$/.test(entry.imageDigest);
  const registryDigest = entry.imageMode === "registry-digest" && typeof entry.image === "string" && entry.image.split("@").at(-1) === entry.imageDigest;
  const localImageId = entry.imageMode === "local-id" && typeof entry.image === "string" && entry.image.length <= 255 && /^[A-Za-z0-9][A-Za-z0-9._:/-]*$/.test(entry.image) && !entry.image.includes("@");
  if (!validDigest || (!registryDigest && !localImageId)) throw new Error(`Invalid pinned runner image for ${id}.`);
  profiles[id] = { adapter, command, image: entry.image, imageDigest: entry.imageDigest, imageMode: entry.imageMode };
}
const store = new RunStore(process.env.PROJECT_RUNNER_DB ?? "/var/lib/codebench-project-runner/runs.sqlite", process.env.PROJECT_RUNNER_ENCRYPTION_KEY);
// A single systemd instance owns the local SQLite queue; recover work after an orderly restart.
store.db.prepare("UPDATE runs SET state='QUEUED',updated_at=? WHERE state='RUNNING'").run(Date.now());
await cleanupStaleTerminalContainers();
let stopping = false, busy = false;
const compareToken = (value) => {
  const candidate = Buffer.from(value ?? ""); const expected = Buffer.from(token);
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
};

async function bodyJson(req, maxBytes = 64 * 1024 * 1024) {
  const chunks = []; let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw Object.assign(new Error("BODY_TOO_LARGE"), { status: 413 });
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw Object.assign(new Error("INVALID_JSON"), { status: 400 }); }
}
function reply(res, status, value) { const body = JSON.stringify(value); res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Content-Length": Buffer.byteLength(body), "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }); res.end(body); }
function terminalOwner(req) {
  const owner = { userId: req.headers["x-codebench-user"], attemptId: req.headers["x-codebench-attempt"], projectItemId: req.headers["x-codebench-project"] };
  return Object.values(owner).every(value => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) ? owner : null;
}
const server = createServer(async (req, res) => {
  if (req.url === "/healthz" && req.method === "GET") return reply(res, 200, { state: "ok" });
  const auth = /^Bearer (.+)$/.exec(req.headers.authorization ?? "");
  if (!auth || !compareToken(auth[1])) return reply(res, 401, { error: "UNAUTHORIZED" });
  try {
    const url = new URL(req.url ?? "/", "http://runner.local");
    if (url.pathname === "/v1/terminals" && req.method === "POST") {
      const input = await bodyJson(req);
      const owner = terminalOwner(req);
      if (!owner || owner.userId !== input?.owner?.userId || owner.attemptId !== input?.owner?.attemptId || owner.projectItemId !== input?.owner?.projectItemId) return reply(res, 400, { error: "INVALID_TERMINAL_OWNER" });
      const validated = validateTerminalRequest(input, profiles);
      await createTerminalSession(input, validated.profile, validated.files, validated.owner);
      return reply(res, 201, { id: input.sessionId, state: "RUNNING" });
    }
    const terminalMatch = /^\/v1\/terminals\/([0-9a-f-]{36})(?:\/(events|input))?$/.exec(url.pathname);
    if (terminalMatch) {
      const [, id, action] = terminalMatch;
      const owner = terminalOwner(req);
      if (!owner) return reply(res, 400, { error: "INVALID_TERMINAL_OWNER" });
      if (!terminalSession(id, owner)) return reply(res, 404, { error: "TERMINAL_NOT_FOUND" });
      if (action === "events" && req.method === "GET") {
        const lastEventId = Number(req.headers["last-event-id"] ?? url.searchParams.get("after") ?? 0);
        if (!Number.isSafeInteger(lastEventId) || lastEventId < 0) return reply(res, 400, { error: "INVALID_EVENT_CURSOR" });
        if (!subscribeTerminal(id, owner, res, lastEventId)) return reply(res, 404, { error: "TERMINAL_NOT_FOUND" });
        return;
      }
      if (action === "input" && req.method === "POST") {
        const body = await bodyJson(req, 8192);
        if (!body || typeof body.text !== "string") return reply(res, 400, { error: "INVALID_TERMINAL_INPUT" });
        writeTerminalInput(id, owner, body.text);
        return reply(res, 202, { accepted: true });
      }
      if (!action && req.method === "DELETE") {
        stopTerminalSession(id, owner);
        return reply(res, 202, { stopped: true });
      }
      return reply(res, 405, { error: "METHOD_NOT_ALLOWED" });
    }
    if (req.url === "/v1/runs" && req.method === "POST") {
      const input = await bodyJson(req);
      const idempotencyKey = req.headers["idempotency-key"];
      if (typeof idempotencyKey !== "string" || idempotencyKey !== input.requestId) return reply(res, 400, { error: "INVALID_IDEMPOTENCY_KEY" });
      validateRunnerRequest(input, profiles);
      const pending = store.db.prepare("SELECT COUNT(*) AS n FROM runs WHERE state IN ('QUEUED','RUNNING')").get().n;
      if (pending >= 200) return reply(res, 503, { error: "QUEUE_FULL" });
      const id = store.submit(randomUUID(), input.requestId, input);
      return reply(res, 202, { id, state: store.status(id).state });
    }
    const match = /^\/v1\/runs\/([0-9a-f-]{36})$/.exec(req.url ?? "");
    if (match && req.method === "GET") {
      const row = store.status(match[1]);
      if (!row) return reply(res, 404, { error: "NOT_FOUND" });
      return reply(res, 200, row.result ? JSON.parse(row.result) : { id: row.id, state: row.state, cases: [] });
    }
    return reply(res, 404, { error: "NOT_FOUND" });
  } catch (error) {
    const code = error?.message;
    const status = error?.status ?? (code === "RUNTIME_PROFILE_NOT_APPROVED" || code === "PROJECT_RUNNER_INFRASTRUCTURE" ? 503 : code === "TERMINAL_CAPACITY_REACHED" ? 429 : code === "TERMINAL_SESSION_ACTIVE" || code === "DIGEST_MISMATCH" ? 409 : 400);
    return reply(res, code === "IDEMPOTENCY_CONFLICT" ? 409 : status, { error: typeof code === "string" && /^[A-Z0-9_]{1,80}$/.test(code) ? code : "REQUEST_REJECTED" });
  }
});

async function worker() {
  let lastPrune = 0;
  while (!stopping) {
    if (Date.now() - lastPrune > 60_000) { try { store.prune(); } catch {} lastPrune = Date.now(); }
    if (busy) { await new Promise((resolve) => setTimeout(resolve, 250)); continue; }
    let job;
    try { job = store.claim(); }
    catch { process.stderr.write("Project runner queue unavailable; retrying.\n"); await new Promise((resolve) => setTimeout(resolve, 1000)); continue; }
    if (!job) { await new Promise((resolve) => setTimeout(resolve, 500)); continue; }
    busy = true;
    try {
      const validated = validateRunnerRequest(job.payload, profiles);
      const result = await executeRun(job.id, job.payload, { ...validated.profile, parsedGraders: validated.parsedGraders }, validated.profile.image);
      store.complete(job.id, result);
    } catch (error) {
      if (error?.message === "RUNNER_SHUTTING_DOWN") store.requeue(job.id);
      else if (error?.message === "PROJECT_RUNNER_INFRASTRUCTURE") store.unavailable(job.id);
      else store.unavailable(job.id);
      process.stderr.write("Project runner job ended unavailable; details suppressed.\n");
    } finally { busy = false; }
  }
}
server.listen(Number(process.env.PORT ?? 8080), process.env.HOST ?? "127.0.0.1");
const workerPromise = worker().catch(() => { process.stderr.write("Project runner worker stopped.\n"); process.exitCode = 1; });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => { stopping = true; requestRunnerShutdown(); stopAllTerminalSessions(); server.close(() => { void workerPromise.then(() => store.close()); }); });
