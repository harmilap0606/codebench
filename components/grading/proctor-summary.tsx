"use client";
import { useMemo, useState } from "react";
import s from "./author-results.module.css";
type Integrity = { consentAt: string; noticeVersion: string | null; cameraOptOut: boolean; mode: string; summary: { counts: Record<string, number>; awayMs: number; outOfFullscreenMs: number; offlineMs: number; pastedChars: number }; risk: { level: "LOW" | "MEDIUM" | "HIGH"; score: number; reasons: string[] }; snapshotCount: number };
type TimelineEvent = { type: string; itemId: string | null; durationMs: number | null; count: number | null; occurredAt: string };
type Snapshot = { id: string; sequence: number; createdAt: string };
const duration = (value: number) => `${Math.round(value / 1000)} sec`;
const eventLabels: Record<string, string> = {
  EXAM_STARTED: "Exam started",
  TAB_HIDDEN: "Tab switched away",
  TAB_VISIBLE: "Returned to assessment tab",
  WINDOW_BLUR: "Assessment window lost focus",
  WINDOW_FOCUS: "Assessment window focused",
  FULLSCREEN_ENTER: "Fullscreen entered",
  FULLSCREEN_EXIT: "Fullscreen exited",
  FULLSCREEN_UNAVAILABLE: "Fullscreen unavailable",
  COPY: "Copied content",
  CUT: "Cut content",
  PASTE: "Pasted content",
  OFFLINE: "Connection lost",
  ONLINE: "Connection restored",
  QUESTION_VIEW: "Question viewed",
  MULTI_MONITOR: "Extended display detected",
  DUPLICATE_TAB: "Attempt opened in another tab",
  CAMERA_STOPPED: "Camera disconnected",
  SCREEN_SHARE_STARTED: "Screen sharing started",
  SCREEN_SHARE_STOPPED: "Screen sharing stopped",
  NO_FACE: "No face detected (sustained)",
  FACE_RETURNED: "Face detected again",
  MULTIPLE_FACES: "Multiple faces detected (sustained)",
  FACE_COUNT_NORMAL: "Face count returned to one",
  HEAD_MOVEMENT: "Sustained head-orientation change",
  HEAD_MOVEMENT_ENDED: "Head orientation returned",
  FACE_ANALYSIS_UNAVAILABLE: "Face/head analysis unavailable",
  UA_CHANGED: "Browser identity changed",
};
export default function ProctorSummary({ versionId, attemptId, integrity, codeLength, questions }: { versionId: string; attemptId: string; integrity: Integrity; codeLength: number | null; questions: { itemId: string; title: string }[] }) {
  const [opened, setOpened] = useState(false), [loading, setLoading] = useState(false), [events, setEvents] = useState<TimelineEvent[]>([]), [snapshots, setSnapshots] = useState<Snapshot[]>([]), [error, setError] = useState("");
  async function load() {
    if (opened || loading) return;
    setLoading(true); setError("");
    try {
      const base = `/api/assessment-versions/${versionId}/results/${attemptId}`;
      const [eventResponse, snapshotResponse] = await Promise.all([fetch(`${base}/proctor-events`, { cache: "no-store" }), fetch(`${base}/proctor-snapshots`, { cache: "no-store" })]);
      if (!eventResponse.ok || !snapshotResponse.ok) throw new Error("Could not load integrity details.");
      const [eventData, snapshotData] = await Promise.all([eventResponse.json(), snapshotResponse.json()]);
      setEvents(eventData); setSnapshots(snapshotData); setOpened(true);
    } catch (cause) { setError((cause as Error).message); }
    finally { setLoading(false); }
  }
  const perQuestion = useMemo(() => {
    const totals = new Map<string, number>();
    for (const event of events) if (event.type === "QUESTION_VIEW" && event.itemId) totals.set(event.itemId, (totals.get(event.itemId) ?? 0) + (event.durationMs ?? 0));
    return totals;
  }, [events]);
  const riskClass = integrity.risk.level === "LOW" ? s.riskLOW : integrity.risk.level === "MEDIUM" ? s.riskMEDIUM : s.riskHIGH;
  return <details className={s.integrity} onToggle={event => { if (event.currentTarget.open) void load(); }}>
    <summary>Integrity review (advisory)</summary>
    <div className={s.integrityBody}>
      <p><strong className={`${s.riskPill} ${riskClass}`}>{integrity.risk.level} · {integrity.risk.score}</strong></p>
      <p>Policy: {integrity.mode.replace("_", " + ")} · Candidate accepted notice {integrity.noticeVersion ?? "(legacy notice not versioned)"} at {new Date(integrity.consentAt).toLocaleString()}.</p>
      <ul>{integrity.risk.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>
      {integrity.cameraOptOut && <p>The candidate declined camera use.</p>}
      <dl>
        <div><dt>Time away from tab</dt><dd>{duration(integrity.summary.awayMs)}</dd></div>
        <div><dt>Time out of fullscreen</dt><dd>{duration(integrity.summary.outOfFullscreenMs)}</dd></div>
        <div><dt>Time offline</dt><dd>{duration(integrity.summary.offlineMs)}</dd></div>
        <div><dt>Paste characters / final code characters</dt><dd>{integrity.summary.pastedChars.toLocaleString()} / {codeLength === null ? "n/a" : codeLength.toLocaleString()}</dd></div>
        <div><dt>Snapshots</dt><dd>{integrity.snapshotCount}</dd></div>
      </dl>
      <h4>Signals by type</h4>
      <ul>{Object.entries(integrity.summary.counts).sort(([a], [b]) => a.localeCompare(b)).map(([type, count]) => <li key={type}>{type}: {count}</li>)}</ul>
      {loading && <p>Loading timeline and snapshots…</p>}
      {error && <p role="alert">{error} <button type="button" onClick={() => { setOpened(false); void load(); }}>Retry</button></p>}
      {opened && <>
        <h4>Event timeline (up to 500)</h4>
        <p>Event times are approximate and use the candidate device clock; exam start uses the server clock.</p>
        <ol>{events.map((event, index) => <li key={`${event.occurredAt}-${index}`}>{new Date(event.occurredAt).toLocaleString()} · {eventLabels[event.type] ?? event.type.replaceAll("_", " ").toLowerCase()}{event.itemId ? ` · ${questions.find(question => question.itemId === event.itemId)?.title ?? "Question"}` : ""}{event.durationMs !== null ? ` · ${duration(event.durationMs)}` : ""}{event.count !== null ? ` · ${event.count} characters` : ""}</li>)}</ol>
        <h4>Time per question</h4>
        <ul>{questions.map(question => <li key={question.itemId}>{question.title}: {duration(perQuestion.get(question.itemId) ?? 0)}</li>)}</ul>
        <h4>Camera snapshots</h4>
        <div className={s.snapshotStrip}>{snapshots.map(snapshot => <a key={snapshot.id} href={`/api/assessment-versions/${versionId}/results/${attemptId}/proctor-snapshots/${snapshot.id}`} target="_blank" rel="noreferrer"><img loading="lazy" src={`/api/assessment-versions/${versionId}/results/${attemptId}/proctor-snapshots/${snapshot.id}`} alt={`Camera snapshot ${snapshot.sequence + 1}`} /><small>{new Date(snapshot.createdAt).toLocaleString()}</small></a>)}</div>
      </>}
      <p className={s.advisory}>These signals are advisory and are not proof of misconduct.</p>
    </div>
  </details>;
}
