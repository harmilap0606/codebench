"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import styles from "./authoring.module.css";

export default function DeleteAssessmentButton({ id, title }: { id: string; title: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function archive() {
    const confirmed = window.confirm(
      `Delete "${title}" from the assessment library?\n\nIt will no longer be available to candidates. Existing invitations, attempts, and audit history will be retained.`,
    );
    if (!confirmed) return;

    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/assessments/${id}`, { method: "DELETE" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Unable to delete this assessment.");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to delete this assessment.");
    } finally {
      setBusy(false);
    }
  }

  return <div className={styles.assessmentDelete}>
    <button className={styles.deleteAssessmentButton} type="button" disabled={busy} onClick={archive}>
      {busy ? "Deleting…" : "Delete assessment"}
    </button>
    {error && <p className={styles.assessmentDeleteError} role="alert">{error}</p>}
  </div>;
}
