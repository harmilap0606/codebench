"use client";
import { useState, type FormEvent } from "react";
import styles from "./authoring.module.css";
export default function CreateForm({ organizations }: { organizations: { id: string; name: string }[] }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); setBusy(true); setError("");
    try { const response = await fetch("/api/assessments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ organizationId: form.get("organizationId"), title: form.get("title"), jobTitle: form.get("jobTitle"), jobDescription: form.get("jobDescription") }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error ?? "Unable to create draft."); window.location.assign(`/recruiter/assessments/${data.id}`);
    } catch (e) { setError(e instanceof Error ? e.message : "Connection failed."); setBusy(false); }
  }
  return <form className={styles.panel} onSubmit={create}><h2>Hiring requirement</h2><p className={styles.subtle}>This creates a private database-backed draft. Candidates cannot access it.</p>
    <label className={styles.label} htmlFor="organizationId">Organization</label><select className={styles.select} name="organizationId" id="organizationId" required disabled={busy} defaultValue=""><option value="" disabled>Select organization</option>{organizations.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
    <label className={styles.label} htmlFor="title">Assessment title</label><input className={styles.input} id="title" name="title" maxLength={160} required disabled={busy}/>
    <label className={styles.label} htmlFor="jobTitle">Job title</label><input className={styles.input} id="jobTitle" name="jobTitle" maxLength={160} required disabled={busy}/>
    <label className={styles.label} htmlFor="jobDescription">Job description / hiring requirement</label><textarea className={styles.textarea} id="jobDescription" name="jobDescription" maxLength={16000} required disabled={busy}/>
    {error && <p className={styles.error} role="alert">{error}</p>}<div className={styles.actions}><button className={styles.button} disabled={busy || !organizations.length}>{busy ? "Creating…" : "Create assessment draft"}</button></div></form>;
}
