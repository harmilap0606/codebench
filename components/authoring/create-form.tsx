"use client";
import { useState, type FormEvent } from "react";
import styles from "./create-form.module.css";

export default function CreateForm({ organizations }: { organizations: { id: string; name: string }[] }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [organizationId, setOrganizationId] = useState("");
  const [title, setTitle] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [jobDescription, setJobDescription] = useState("");

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/assessments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationId: form.get("organizationId"),
          title: form.get("title"),
          jobTitle: form.get("jobTitle"),
          jobDescription: form.get("jobDescription"),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to create draft.");
      window.location.assign(`/recruiter/assessments/${data.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Connection failed.");
      setBusy(false);
    }
  }

  const selectedOrg = organizations.find((o) => o.id === organizationId)?.name ?? "";
  const wordCount = jobDescription.trim() ? jobDescription.trim().split(/\s+/).length : 0;
  const checks = [
    { label: "Organization", done: Boolean(organizationId) },
    { label: "Assessment title", done: title.trim().length > 0 },
    { label: "Job title", done: jobTitle.trim().length > 0 },
    { label: "Hiring requirement", done: jobDescription.trim().length > 0 },
  ];
  const readyCount = checks.filter((c) => c.done).length;
  const allReady = readyCount === checks.length;

  return (
    <div className={styles.page}>
      <form className={styles.workbenchForm} onSubmit={create}>
        <header className={styles.header}>
          <div className={styles.headerMain}>
            <p className={styles.eyebrow}>New assessment</p>
            <h1 className={styles.title}>Create a draft</h1>
          </div>
          <div className={styles.headerMeta}>
            <span className={styles.scopeTag}>Private draft</span>
            <span className={`${styles.scopeTag} ${allReady ? styles.scopeTagReady : ""}`}>
              {readyCount}/4 ready
            </span>
          </div>
        </header>

        <div className={styles.splitGrid}>
          <section className={styles.editorCard} aria-label="Assessment details">
            <div className={styles.sectionLabelRow}>
              <h2 className={styles.sectionLabel}>Draft specification</h2>
              <span className={styles.sectionHint}>All fields required</span>
            </div>

            <div className={styles.fieldRow}>
              <div className={styles.field}>
                <label className={styles.label} htmlFor="organizationId">
                  Organization
                </label>
                <select
                  className={styles.select}
                  name="organizationId"
                  id="organizationId"
                  required
                  disabled={busy}
                  value={organizationId}
                  onChange={(e) => setOrganizationId(e.target.value)}
                >
                  <option value="" disabled>
                    Select organization…
                  </option>
                  {organizations.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className={styles.field}>
                <div className={styles.labelRow}>
                  <label className={styles.label} htmlFor="jobTitle">
                    Job title
                  </label>
                  <span className={styles.counter}>{jobTitle.length}/160</span>
                </div>
                <input
                  className={styles.input}
                  id="jobTitle"
                  name="jobTitle"
                  maxLength={160}
                  required
                  disabled={busy}
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  placeholder="e.g. Senior Software Engineer"
                />
              </div>
            </div>

            <div className={styles.field}>
              <div className={styles.labelRow}>
                <label className={styles.label} htmlFor="title">
                  Assessment title
                </label>
                <span className={styles.counter}>{title.length}/160</span>
              </div>
              <input
                className={styles.input}
                id="title"
                name="title"
                maxLength={160}
                required
                disabled={busy}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Backend Engineer — Take-home Challenge"
              />
            </div>

            <div className={styles.field}>
              <div className={styles.labelRow}>
                <label className={styles.label} htmlFor="jobDescription">
                  Job description / hiring requirement
                </label>
                <span className={styles.counter}>
                  {wordCount} words · {jobDescription.length.toLocaleString()}/16,000
                </span>
              </div>
              <textarea
                className={styles.textarea}
                id="jobDescription"
                name="jobDescription"
                maxLength={16000}
                required
                disabled={busy}
                value={jobDescription}
                onChange={(e) => setJobDescription(e.target.value)}
                placeholder="Describe the role, required skills, and what you're looking for in a candidate…"
              />
              <span className={styles.hint}>
                Used to tailor AI-generated questions. Max 16 000 characters.
              </span>
            </div>

            {error && (
              <p className={styles.error} role="alert">
                {error}
              </p>
            )}
          </section>

          <aside className={styles.blueprintRail} aria-label="Live draft blueprint">
            <div className={styles.railCard}>
              <div className={styles.railHead}>
                <h2 className={styles.railTitle}>Draft blueprint</h2>
                <span className={`${styles.railStatus} ${allReady ? styles.railStatusReady : ""}`}>
                  {allReady ? "READY" : `${readyCount}/4 COMPLETE`}
                </span>
              </div>

              <dl className={styles.specList}>
                <div className={styles.specRow}>
                  <dt>Organization</dt>
                  <dd className={selectedOrg ? undefined : styles.specPlaceholder}>
                    {selectedOrg || "Not selected"}
                  </dd>
                </div>
                <div className={styles.specRow}>
                  <dt>Assessment</dt>
                  <dd className={title.trim() ? undefined : styles.specPlaceholder}>
                    {title.trim() || "Untitled draft"}
                  </dd>
                </div>
                <div className={styles.specRow}>
                  <dt>Role</dt>
                  <dd className={jobTitle.trim() ? undefined : styles.specPlaceholder}>
                    {jobTitle.trim() || "Not specified"}
                  </dd>
                </div>
                <div className={styles.specRow}>
                  <dt>Brief</dt>
                  <dd className={wordCount > 0 ? undefined : styles.specPlaceholder}>
                    {wordCount > 0 ? `${wordCount} words (${jobDescription.length} chars)` : "Empty"}
                  </dd>
                </div>
              </dl>

              <ul className={styles.checklist} aria-label="Required field readiness">
                {checks.map((item) => (
                  <li
                    key={item.label}
                    className={`${styles.checkItem} ${item.done ? styles.checkItemDone : ""}`}
                  >
                    <span>{item.label}</span>
                    <span className={styles.checkFlag}>{item.done ? "[OK]" : "[REQ]"}</span>
                  </li>
                ))}
              </ul>

              <div className={styles.pipeline} aria-label="Authoring workflow">
                <div className={`${styles.pipelineStep} ${styles.pipelineStepActive}`}>
                  <span className={styles.pipelineNum}>01</span>
                  <span className={styles.pipelineText}>Create draft</span>
                </div>
                <div className={styles.pipelineStep}>
                  <span className={styles.pipelineNum}>02</span>
                  <span className={styles.pipelineText}>Add / AI brief</span>
                </div>
                <div className={styles.pipelineStep}>
                  <span className={styles.pipelineNum}>03</span>
                  <span className={styles.pipelineText}>Validate &amp; ship</span>
                </div>
              </div>

              <div className={styles.actions}>
                <button className={styles.btn} disabled={busy || !organizations.length}>
                  {busy ? (
                    <>
                      <span className={styles.spinner} aria-hidden="true" />
                      Creating…
                    </>
                  ) : (
                    "Create assessment draft →"
                  )}
                </button>
              </div>
            </div>
          </aside>
        </div>
      </form>
    </div>
  );
}
