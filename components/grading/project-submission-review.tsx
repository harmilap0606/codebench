"use client";

import { useState } from "react";
import s from "./author-results.module.css";

type ProjectSubmission = {
  revision: number;
  savedAt: string;
  files: { path: string; content: string; sha256: string }[];
};

export default function ProjectSubmissionReview({
  versionId,
  attemptId,
  project,
}: {
  versionId: string;
  attemptId: string;
  project: {
    itemId: string;
    position: number;
    title: string;
    revision: number;
    savedAt: string;
    files: string[];
  };
}) {
  const [submission, setSubmission] = useState<ProjectSubmission | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    if (busy || submission) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        `/api/assessment-versions/${versionId}/results/${attemptId}/projects/${project.itemId}`,
        { cache: "no-store", signal: AbortSignal.timeout(15000) },
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to load project files.");
      setSubmission(data as ProjectSubmission);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load project files.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={s.questionBlock}>
      <h3 className={s.questionTitle}>
        {project.position}. {project.title} · Project submission
      </h3>
      <p className={s.codeMeta}>
        Saved revision {project.revision} · {new Date(project.savedAt).toLocaleString()} · {project.files.length} files
      </p>
      <button className={s.refreshBtn} type="button" disabled={busy} onClick={() => void load()}>
        {busy ? "Loading files…" : submission ? "Files loaded" : "Load submitted files"}
      </button>
      {error && <p role="alert" className={s.error}>{error}</p>}
      {submission?.files.map((file) => (
        <div key={file.path}>
          <p className={s.codeMeta}>{file.path} · SHA-256 {file.sha256}</p>
          <pre className={s.pre}>{file.content}</pre>
        </div>
      ))}
    </section>
  );
}
