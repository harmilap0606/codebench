import { z } from "zod";

export const CLIENT_EVENT_TYPES = ["TAB_HIDDEN", "TAB_VISIBLE", "WINDOW_BLUR", "WINDOW_FOCUS", "FULLSCREEN_ENTER", "FULLSCREEN_EXIT", "FULLSCREEN_UNAVAILABLE", "COPY", "CUT", "PASTE", "OFFLINE", "ONLINE", "QUESTION_VIEW", "MULTI_MONITOR", "DUPLICATE_TAB", "CAMERA_STOPPED", "SCREEN_SHARE_STARTED", "SCREEN_SHARE_STOPPED", "NO_FACE", "FACE_RETURNED", "MULTIPLE_FACES", "FACE_COUNT_NORMAL", "HEAD_MOVEMENT", "HEAD_MOVEMENT_ENDED", "FACE_ANALYSIS_UNAVAILABLE"] as const;
export const SERVER_EVENT_TYPES = ["UA_CHANGED"] as const;
export const proctorBatchRequest = z.object({ events: z.array(z.object({ type: z.enum(CLIENT_EVENT_TYPES), itemId: z.uuid().optional(), durationMs: z.number().int().min(0).max(86_400_000).optional(), count: z.number().int().min(0).max(1_000_000).optional(), occurredAt: z.number().int().min(0).max(8_640_000_000_000_000).optional() }).strict()).min(1).max(50) }).strict();
export const MAX_PROCTOR_EVENTS_PER_ATTEMPT = 3000;
export const PROCTORING_NOTICE_VERSION = "codebench-proctor-v2";
export const MAX_SNAPSHOT_BYTES = 60 * 1024;
export const MAX_SNAPSHOTS_PER_ATTEMPT = 400;
export const LARGE_JUMP_CHARS = 400;
export const LARGE_JUMP_SECONDS = 10;
export const FACE_ANALYSIS_EVENT_TYPES = ["NO_FACE", "FACE_RETURNED", "MULTIPLE_FACES", "FACE_COUNT_NORMAL", "HEAD_MOVEMENT", "HEAD_MOVEMENT_ENDED", "FACE_ANALYSIS_UNAVAILABLE"] as const;
const MAX_CATEGORY_SCORE = 10;
const RISK_WEIGHTS = { tabHidden: 1, longAway: 3, fullscreenExit: 2, largePaste: 2, largeCodeJump: 2, cameraStopped: 4, noFace: 3, multipleFaces: 5, headMovement: 2, screenShareStopped: 3, multiMonitor: 2, duplicateTab: 3, uaChanged: 3 } as const;

export type ProctorEventLike = { type: string; itemId?: string | null; durationMs?: number | null; count?: number | null; occurredAt?: number | null };
export type ProctorTimelineEvent = { type: string; itemId: string | null; durationMs: number | null; count: number | null; occurredAt: Date };
export function chronologicalProctorTimeline(startedAt: Date, events: ProctorTimelineEvent[]) {
  return [{ type: "EXAM_STARTED", itemId: null, durationMs: null, count: null, occurredAt: startedAt }, ...events]
    .sort((left, right) => left.occurredAt.getTime() - right.occurredAt.getTime());
}
export function summarizeProctorEvents(events: ProctorEventLike[]) {
  const counts: Record<string, number> = {}, perQuestionMs: Record<string, number> = {};
  let awayMs = 0, outOfFullscreenMs = 0, offlineMs = 0, pastedChars = 0, largePastes = 0;
  for (const event of events) {
    counts[event.type] = (counts[event.type] ?? 0) + 1;
    if (event.type === "TAB_VISIBLE") awayMs += event.durationMs ?? 0;
    if (event.type === "FULLSCREEN_ENTER") outOfFullscreenMs += event.durationMs ?? 0;
    if (event.type === "ONLINE") offlineMs += event.durationMs ?? 0;
    if (event.type === "PASTE") { pastedChars += event.count ?? 0; if ((event.count ?? 0) >= 200) largePastes += 1; }
    if (event.type === "QUESTION_VIEW" && event.itemId) perQuestionMs[event.itemId] = (perQuestionMs[event.itemId] ?? 0) + (event.durationMs ?? 0);
  }
  return { counts, awayMs, outOfFullscreenMs, offlineMs, pastedChars, largePastes, perQuestionMs };
}

export function proctorRisk(summary: ReturnType<typeof summarizeProctorEvents>, extras: { largeCodeJumps: number; snapshotCount: number; cameraOptOut: boolean }) {
  const cap = (value: number) => Math.min(MAX_CATEGORY_SCORE, value);
  const reasons: string[] = [];
  let score = 0;
  const add = (points: number, reason: string) => { if (points > 0) { score += points; reasons.push(reason); } };
  add(cap((summary.counts.TAB_HIDDEN ?? 0) * RISK_WEIGHTS.tabHidden + (summary.awayMs > 60_000 ? RISK_WEIGHTS.longAway : 0)), "The assessment tab was left multiple times.");
  add(cap((summary.counts.FULLSCREEN_EXIT ?? 0) * RISK_WEIGHTS.fullscreenExit), "Fullscreen was exited during the attempt.");
  add(cap(summary.largePastes * RISK_WEIGHTS.largePaste), "Large paste activity was recorded.");
  add(cap(extras.largeCodeJumps * RISK_WEIGHTS.largeCodeJump), "Several large code changes were saved quickly.");
  add(cap((summary.counts.CAMERA_STOPPED ?? 0) * RISK_WEIGHTS.cameraStopped), "The camera stopped during the attempt.");
  add(cap((summary.counts.NO_FACE ?? 0) * RISK_WEIGHTS.noFace), "No face was detected for a sustained period.");
  add(cap((summary.counts.MULTIPLE_FACES ?? 0) * RISK_WEIGHTS.multipleFaces), "Multiple faces were detected for a sustained period.");
  add(cap((summary.counts.HEAD_MOVEMENT ?? 0) * RISK_WEIGHTS.headMovement), "A sustained head-orientation change was detected.");
  add(cap((summary.counts.SCREEN_SHARE_STOPPED ?? 0) * RISK_WEIGHTS.screenShareStopped), "Screen sharing was stopped.");
  add(cap((summary.counts.MULTI_MONITOR ?? 0) * RISK_WEIGHTS.multiMonitor), "An extended display was detected.");
  add(cap((summary.counts.DUPLICATE_TAB ?? 0) * RISK_WEIGHTS.duplicateTab), "The attempt was open in another tab.");
  add(cap((summary.counts.UA_CHANGED ?? 0) * RISK_WEIGHTS.uaChanged), "The browser user agent changed during the attempt.");
  if (extras.cameraOptOut) reasons.push("The candidate declined camera use.");
  if (!reasons.length) reasons.push("No notable proctoring signals were recorded.");
  return { level: score >= 15 ? "HIGH" as const : score >= 6 ? "MEDIUM" as const : "LOW" as const, score, reasons };
}
