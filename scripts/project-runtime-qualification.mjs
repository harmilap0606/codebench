#!/usr/bin/env node
/**
 * Qualify one configured project-runner profile before enabling it in CodeBench.
 * This intentionally tests the runner API, pinned image, grader adapter, PTY,
 * multi-file workspace, and cleanup without touching the database.
 *
 * Required environment: PROJECT_RUNNER_URL, PROJECT_RUNNER_TOKEN,
 * PROJECT_RUNTIME_IMAGE_DIGEST (sha256:<64 lowercase hex>).
 * Optional: PROJECT_RUNTIME_PROFILE_ID (defaults to the React/Vite profile).
 */
import { createHash, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";

const profileId = process.env.PROJECT_RUNTIME_PROFILE_ID ?? "node24-react-vite-v1";
const imageDigest = process.env.PROJECT_RUNTIME_IMAGE_DIGEST ?? "";
const configuredUrl = process.env.PROJECT_RUNNER_URL ?? "";
const token = process.env.PROJECT_RUNNER_TOKEN ?? "";

function fail(message) {
  console.error(`RUNTIME_QUALIFICATION_FAILED: ${message}`);
  process.exitCode = 1;
}

if (!configuredUrl || token.length < 32 || !/^sha256:[a-f0-9]{64}$/.test(imageDigest)) {
  fail("Set PROJECT_RUNNER_URL, PROJECT_RUNNER_TOKEN, and PROJECT_RUNTIME_IMAGE_DIGEST; secret values are not printed.");
  process.exit();
}

let base;
try {
  const url = new URL(configuredUrl);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) throw new Error();
  base = url.toString().replace(/\/$/, "");
} catch {
  fail("PROJECT_RUNNER_URL must be a private HTTPS base URL without credentials, query, or fragment.");
  process.exit();
}

async function api(path, init = {}) {
  const response = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
    cache: "no-store",
    redirect: "error",
    signal: init.signal ?? AbortSignal.timeout(15_000),
  });
  const text = await response.text();
  let body;
  try { body = text ? JSON.parse(text) : null; } catch { throw new Error(`Runner returned non-JSON HTTP ${response.status}.`); }
  if (!response.ok) throw new Error(`Runner rejected qualification request (HTTP ${response.status}, ${body?.error ?? "UNKNOWN"}).`);
  return body;
}

function sha(value) { return createHash("sha256").update(value, "utf8").digest("hex"); }
function submissionDigest(files) {
  const canonical = [...files].sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0).map((file) => [file.path, file.content]);
  return sha(JSON.stringify(canonical));
}
function withSha(files) { return files.map((file) => ({ ...file, sha256: sha(file.content) })); }

async function qualifyGrading() {
  const candidateFiles = withSha([
    { path: "index.html", content: '<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Runtime check</title></head><body><div id="root"></div><script type="module" src="/src.jsx"></script></body></html>\n' },
    { path: "src.jsx", content: 'import React from "react";\nimport { createRoot } from "react-dom/client";\ncreateRoot(document.getElementById("root")).render(<main><h1>CodeBench runtime ready</h1></main>);\n' },
  ]);
  const graderId = randomUUID();
  const graderContent = JSON.stringify({
    schemaVersion: 1,
    adapter: "react-browser",
    cases: [{ name: "runtime qualification", steps: [], assertions: [{ kind: "visibleText", text: "CodeBench runtime ready" }], expected: [true] }],
  });
  const privateGraderFiles = withSha([{ id: graderId, path: "grader.json", content: graderContent }]);
  const requestId = randomUUID();
  const request = {
    schemaVersion: 1,
    requestId,
    purpose: "REFERENCE_VALIDATION",
    runtimeProfileId: profileId,
    imageDigest,
    submissionDigest: submissionDigest(candidateFiles),
    privateTestDigest: submissionDigest(privateGraderFiles),
    candidateFiles,
    privateGraderFiles,
  };
  const accepted = await api("/v1/runs", { method: "POST", headers: { "Idempotency-Key": requestId }, body: JSON.stringify(request) });
  if (!accepted?.id || !["QUEUED", "RUNNING"].includes(accepted.state)) throw new Error("Runner returned an invalid grading receipt.");
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    const result = await api(`/v1/runs/${encodeURIComponent(accepted.id)}`);
    if (["QUEUED", "RUNNING"].includes(result?.state)) { await delay(1000); continue; }
    if (result?.state !== "COMPLETED" || result.cases?.length !== 1 || result.cases[0].id !== graderId || result.cases[0].state !== "PASSED") {
      throw new Error(`Pinned-image React grading did not pass (state=${result?.state ?? "unknown"}, case=${result?.cases?.[0]?.state ?? "missing"}, code=${result?.cases?.[0]?.errorCode ?? "none"}).`);
    }
    return;
  }
  throw new Error("Pinned-image React grading exceeded the 120 second qualification window.");
}

async function qualifyTerminal() {
  const owner = { userId: randomUUID(), attemptId: randomUUID(), projectItemId: randomUUID() };
  const sessionId = randomUUID();
  const files = withSha([
    { path: "README.md", content: "Runtime qualification workspace\n" },
    { path: "package.json", content: '{"name":"runtime-qualification","private":true,"type":"module","scripts":{"test":"vitest run","build":"vite build"}}\n' },
    { path: "vite.config.js", content: 'import { defineConfig } from "vitest/config";\nimport react from "@vitejs/plugin-react";\nexport default defineConfig({ plugins: [react()], test: { environment: "jsdom" } });\n' },
    { path: "index.html", content: '<!doctype html><html><body><div id="root"></div><script type="module" src="/src/main.jsx"></script></body></html>\n' },
    { path: "src/main.jsx", content: 'import React from "react";\nimport { createRoot } from "react-dom/client";\ncreateRoot(document.getElementById("root")).render(<main>Runtime ready</main>);\n' },
    { path: "src/runtime.test.jsx", content: 'import React, { useState } from "react";\nimport { fireEvent, render, screen } from "@testing-library/react";\nimport "@testing-library/jest-dom/vitest";\nimport { expect, it } from "vitest";\nfunction Counter() { const [count, setCount] = useState(0); return <><p>Count: {count}</p><button type="button" onClick={() => setCount(current => current + 1)}>Increment</button></>; }\nit("runs the visible counter interaction", () => { render(<Counter />); fireEvent.click(screen.getByRole("button", { name: "Increment" })); expect(screen.getByText("Count: 1")).toBeVisible(); });\n' },
  ]);
  const ownerHeaders = {
    "X-CodeBench-User": owner.userId,
    "X-CodeBench-Attempt": owner.attemptId,
    "X-CodeBench-Project": owner.projectItemId,
  };
  let events;
  let reader;
  try {
    const started = await api("/v1/terminals", {
      method: "POST",
      headers: ownerHeaders,
      body: JSON.stringify({ schemaVersion: 1, sessionId, owner, runtimeProfileId: profileId, imageDigest, remainingMs: 120_000, files }),
      signal: AbortSignal.timeout(35_000),
    });
    if (started?.id !== sessionId || started.state !== "RUNNING") throw new Error("Runner returned an invalid terminal receipt.");
    const controller = new AbortController();
    const eventResponse = await fetch(`${base}/v1/terminals/${sessionId}/events`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "text/event-stream", ...ownerHeaders },
      cache: "no-store", redirect: "error", signal: controller.signal,
    });
    if (!eventResponse.ok || !eventResponse.body) throw new Error(`Runner could not stream terminal events (HTTP ${eventResponse.status}).`);
    events = controller;
    reader = eventResponse.body.getReader();
    let buffer = "";
    let testOutputBuffer = "";
    let ready = false;
    const nonce = `CB_RUNTIME_TERMINAL_${randomUUID().replaceAll("-", "")}`;
    let disableEchoSent = false;
    let probeSent = false;
    const deadline = Date.now() + 90_000;
    while (Date.now() < deadline) {
      const next = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("PTY event stream timed out.")), Math.max(1, deadline - Date.now()));
        reader.read().then(resolve, reject).finally(() => clearTimeout(timer));
      });
      if (next.done) break;
      buffer += new TextDecoder().decode(next.value, { stream: true });
      let split;
      while ((split = buffer.indexOf("\n\n")) >= 0) {
        const frame = buffer.slice(0, split);
        buffer = buffer.slice(split + 2);
        const eventName = /^event: (.+)$/m.exec(frame)?.[1];
        const dataLine = /^data: (.+)$/m.exec(frame)?.[1];
        if (!eventName || !dataLine) continue;
        let data;
        try { data = JSON.parse(dataLine); } catch { continue; }
        if (eventName === "ready") ready = true;
        if (eventName === "exit") throw new Error(`PTY exited during qualification (code=${data.code ?? "none"}).`);
        if (eventName === "notice") throw new Error("Runner reported a terminal infrastructure notice.");
        if (ready && !disableEchoSent) {
          await api(`/v1/terminals/${sessionId}/input`, { method: "POST", headers: ownerHeaders, body: JSON.stringify({ text: "stty -echo\n" }) });
          disableEchoSent = true;
          await delay(150);
          await api(`/v1/terminals/${sessionId}/input`, { method: "POST", headers: ownerHeaders, body: JSON.stringify({ text: `test -f README.md && npm test && npm run build && test -f dist/index.html; code=$?; printf '\\n${nonce}:%s\\n' "$code"\n` }) });
          probeSent = true;
        }
        if (eventName === "output" && probeSent && typeof data.text === "string") {
          testOutputBuffer = (testOutputBuffer + data.text).slice(-256);
          const result = new RegExp(`${nonce}:(\\d+)`).exec(testOutputBuffer);
          if (result) {
            if (result[1] !== "0") {
              const detail = testOutputBuffer.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ").replace(/\s+/g, " ").slice(-180);
              throw new Error(`PTY visible-test/build smoke check failed (exit code ${result[1]}): ${detail || "no command output"}`);
            }
            return;
          }
        }
      }
    }
    throw new Error("PTY did not finish the Vitest counter test and Vite build within 90 seconds.");
  } finally {
    events?.abort();
    await reader?.cancel().catch(() => {});
    await api(`/v1/terminals/${sessionId}`, { method: "DELETE", headers: ownerHeaders, signal: AbortSignal.timeout(5000) }).catch(() => {});
  }
}

try {
  const health = await fetch(`${base}/healthz`, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000) });
  if (!health.ok) throw new Error(`Runner health check returned HTTP ${health.status}.`);
  console.log("PASS runner HTTPS health");
  await qualifyGrading();
  console.log("PASS exact-digest React/Vite private grading through runsc");
  await qualifyTerminal();
  console.log("PASS isolated PTY ran the Vitest counter test and built a Vite app using vitest/config");
  console.log(`QUALIFIED profile=${profileId} image=${imageDigest}`);
  console.log("This qualifies the runner host only. CodeBench remains disabled until its server environment is configured and the recruiter-to-candidate workflow is exercised.");
} catch (error) {
  fail(error instanceof Error ? error.message : "Unexpected qualification failure.");
}
