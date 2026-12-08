import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { proctorBatchRequest, proctorRisk, summarizeProctorEvents } from "../lib/proctoring/core";

const id = "b4fcf130-5c3d-46ea-9f95-a8e1ce908bc5";
test("proctor event batches accept only bounded client signals", () => {
  assert.equal(proctorBatchRequest.safeParse({ events: [{ type: "PASTE", itemId: id, count: 12 }] }).success, true);
  for (const value of [{ events: [{ type: "UA_CHANGED" }] }, { events: [{ type: "PASTE", text: "secret" }] }, { events: [{ type: "TAB_HIDDEN", durationMs: -1 }] }, { events: Array.from({ length: 51 }, () => ({ type: "COPY" })) }]) assert.equal(proctorBatchRequest.safeParse(value).success, false);
  assert.equal(proctorBatchRequest.safeParse({ events: [] }).success, false);
  assert.equal(proctorBatchRequest.safeParse({ events: [{ type: "PASTE", count: 1_000_001 }] }).success, false);
});
test("proctor summaries total durations, paste counts and per-question time", () => {
  const summary = summarizeProctorEvents([{ type: "TAB_VISIBLE", durationMs: 1200 }, { type: "FULLSCREEN_ENTER", durationMs: 700 }, { type: "ONLINE", durationMs: 300 }, { type: "PASTE", count: 210 }, { type: "QUESTION_VIEW", itemId: id, durationMs: 5000 }]);
  assert.equal(summary.awayMs, 1200); assert.equal(summary.outOfFullscreenMs, 700); assert.equal(summary.offlineMs, 300); assert.equal(summary.pastedChars, 210); assert.equal(summary.largePastes, 1); assert.equal(summary.perQuestionMs[id], 5000);
});
test("risk levels and per-category caps are stable", () => {
  assert.equal(proctorRisk(summarizeProctorEvents([]), { largeCodeJumps: 0, snapshotCount: 0, cameraOptOut: false }).level, "LOW");
  assert.equal(proctorRisk(summarizeProctorEvents(Array.from({ length: 6 }, () => ({ type: "TAB_HIDDEN" }))), { largeCodeJumps: 0, snapshotCount: 0, cameraOptOut: false }).level, "MEDIUM");
  const highSummary = summarizeProctorEvents([...Array.from({ length: 5 }, () => ({ type: "MULTIPLE_FACES" })), ...Array.from({ length: 3 }, () => ({ type: "SCREEN_SHARE_STOPPED" }))]);
  assert.equal(proctorRisk(highSummary, { largeCodeJumps: 0, snapshotCount: 0, cameraOptOut: false }).level, "HIGH");
  assert.ok(proctorRisk(summarizeProctorEvents(Array.from({ length: 100 }, () => ({ type: "CAMERA_STOPPED" }))), { largeCodeJumps: 0, snapshotCount: 0, cameraOptOut: false }).score <= 10);
});
test("proctor ingestion route uses the same-origin mutation guard", () => {
  const route = readFileSync("app/api/candidate/attempts/[id]/proctor-events/route.ts", "utf8");
  assert.match(route, /mutationGuard\(request\)/);
});
test("enabled proctoring requires camera preflight and blocks an opted-out start", () => {
  const startCard = readFileSync("components/candidate-v2/start-card.tsx", "utf8");
  const startService = readFileSync("lib/server/attempts.ts", "utf8");
  const workspace = readFileSync("components/candidate-v2/exam-workspace.tsx", "utf8");
  assert.match(startCard, /navigator\.mediaDevices\?\.getUserMedia/);
  assert.doesNotMatch(startCard, /I cannot use a camera/);
  assert.match(startService, /input\.cameraOptOut === true/);
  assert.match(workspace, /Camera access is required/);
});
