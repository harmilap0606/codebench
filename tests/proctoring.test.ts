import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chronologicalProctorTimeline, proctorBatchRequest, proctorRisk, summarizeProctorEvents } from "../lib/proctoring/core";
import { advanceSustainedSignal, hasHeadOrientationChanged, headOrientation } from "../lib/proctoring/signals";

const id = "b4fcf130-5c3d-46ea-9f95-a8e1ce908bc5";
test("proctor event batches accept only bounded client signals", () => {
  assert.equal(proctorBatchRequest.safeParse({ events: [{ type: "PASTE", itemId: id, count: 12 }] }).success, true);
  for (const value of [{ events: [{ type: "UA_CHANGED" }] }, { events: [{ type: "PASTE", text: "secret" }] }, { events: [{ type: "TAB_HIDDEN", durationMs: -1 }] }, { events: Array.from({ length: 51 }, () => ({ type: "COPY" })) }]) assert.equal(proctorBatchRequest.safeParse(value).success, false);
  assert.equal(proctorBatchRequest.safeParse({ events: [] }).success, false);
  assert.equal(proctorBatchRequest.safeParse({ events: [{ type: "PASTE", count: 1_000_001 }] }).success, false);
  assert.equal(proctorBatchRequest.safeParse({ events: [{ type: "HEAD_MOVEMENT", occurredAt: 1_700_000_000_000 }] }).success, true);
  assert.equal(proctorBatchRequest.safeParse({ events: [{ type: "HEAD_MOVEMENT", occurredAt: 8_640_000_000_000_001 }] }).success, false);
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
test("sustained proctoring signals debounce and emit a recovery duration", () => {
  let state = { since: null as number | null, active: false };
  let transition = advanceSustainedSignal(state, true, 1000, 5000); state = transition.state;
  assert.equal(transition.started, false);
  transition = advanceSustainedSignal(state, true, 5999, 5000); state = transition.state;
  assert.equal(transition.started, false);
  transition = advanceSustainedSignal(state, true, 6000, 5000); state = transition.state;
  assert.equal(transition.started, true);
  transition = advanceSustainedSignal(state, true, 7000, 5000); state = transition.state;
  assert.equal(transition.started, false);
  transition = advanceSustainedSignal(state, false, 8000, 5000);
  assert.equal(transition.ended, true);
  assert.equal(transition.durationMs, 7000);
});
test("head orientation estimates use facial landmarks and detect sustained changes", () => {
  const landmarks = Array.from({ length: 264 }, () => ({ x: 0.5, y: 0.5 }));
  landmarks[33] = { x: 0.4, y: 0.4 };
  landmarks[263] = { x: 0.6, y: 0.4 };
  landmarks[1] = { x: 0.5, y: 0.5 };
  landmarks[13] = { x: 0.5, y: 0.6 };
  landmarks[14] = { x: 0.5, y: 0.62 };
  const baseline = headOrientation(landmarks);
  assert.ok(baseline);
  landmarks[1] = { x: 0.56, y: 0.55 };
  const changed = headOrientation(landmarks);
  assert.ok(changed);
  assert.equal(hasHeadOrientationChanged(changed, baseline), true);
});
test("recruiter timeline includes exam start and sorts by event occurrence time", () => {
  const start = new Date("2026-01-01T10:00:00.000Z");
  const timeline = chronologicalProctorTimeline(start, [
    { type: "FULLSCREEN_EXIT", itemId: null, durationMs: null, count: null, occurredAt: new Date("2026-01-01T10:12:00.000Z") },
    { type: "TAB_HIDDEN", itemId: null, durationMs: null, count: null, occurredAt: new Date("2026-01-01T10:08:00.000Z") },
  ]);
  assert.deepEqual(timeline.map(event => event.type), ["EXAM_STARTED", "TAB_HIDDEN", "FULLSCREEN_EXIT"]);
});
test("proctor ingestion route uses the same-origin mutation guard", () => {
  const route = readFileSync("app/api/candidate/attempts/[id]/proctor-events/route.ts", "utf8");
  assert.match(route, /mutationGuard\(request\)/);
});
test("enabled proctoring requires camera preflight and blocks an opted-out start", () => {
  const startCard = readFileSync("components/attempts/start-attempt.tsx", "utf8");
  const startService = readFileSync("lib/server/attempts.ts", "utf8");
  const workspace = readFileSync("components/candidate-v2/exam-workspace.tsx", "utf8");
  const workspaceStyles = readFileSync("components/candidate-v2/exam-workspace.module.css", "utf8");
  assert.match(startCard, /navigator\.mediaDevices\?\.getUserMedia/);
  assert.doesNotMatch(startCard, /I cannot use a camera/);
  assert.match(startService, /input\.cameraOptOut === true/);
  assert.match(startService, /input\.fullscreenPreflight !== true/);
  assert.match(startCard, /document\.documentElement\.requestFullscreen/);
  assert.match(startCard, /fullscreenPreflight: fullscreenRequired && Boolean\(document\.fullscreenElement\)/);
  assert.match(workspace, /Camera access is required/);
  assert.match(workspaceStyles, /\.cameraGate,\s*\.fullscreenGate\s*\{\s*position:\s*fixed;\s*inset:\s*0;/);
});
