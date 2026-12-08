"use client";
import { useState } from "react";
import s from "./author-results.module.css";
type Revision = { revision: number; createdAt: string; length: number; language: string };
export default function CodePlayback({ versionId, attemptId, itemId }: { versionId: string; attemptId: string; itemId: string }) {
  const [open, setOpen] = useState(false), [rows, setRows] = useState<Revision[]>([]), [index, setIndex] = useState(0), [source, setSource] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  async function loadRevision(list = rows, next = index) {
    const meta = list[next]; if (!meta) return;
    setIndex(next); setBusy(true); setError("");
    try { const r = await fetch(`/api/assessment-versions/${versionId}/results/${attemptId}/revisions/${itemId}/${meta.revision}`, { cache: "no-store" }); const d = await r.json(); if (!r.ok) throw new Error(d.error ?? "Unable to load revision."); setSource(d.sourceCode); }
    catch (cause) { setError((cause as Error).message); } finally { setBusy(false); }
  }
  async function loadList() {
    if (rows.length) return;
    setBusy(true); setError("");
    try { const r = await fetch(`/api/assessment-versions/${versionId}/results/${attemptId}/revisions/${itemId}`, { cache: "no-store" }); const d = await r.json(); if (!r.ok) throw new Error(d.error ?? "Unable to load revisions."); setRows(d); if (d.length) await loadRevision(d, 0); }
    catch (cause) { setError((cause as Error).message); } finally { setBusy(false); }
  }
  return <details className={s.playback} onToggle={event => { const next = event.currentTarget.open; setOpen(next); if (next) void loadList(); }}>
    <summary>Code playback</summary>
    {busy && <p>Loading saved code…</p>}{error && <p role="alert">{error}</p>}
    {open && rows.length > 0 && <>
      <label>Revision {rows[index].revision} of {rows.length}<input aria-label="Code revision" type="range" min={0} max={rows.length - 1} value={index} onChange={event => void loadRevision(rows, Number(event.target.value))} /></label>
      <p>{rows[index].language} · {new Date(rows[index].createdAt).toLocaleString()} · {rows[index].length.toLocaleString()} characters</p>
      <pre className={s.pre}>{source}</pre>
    </>}
  </details>;
}
