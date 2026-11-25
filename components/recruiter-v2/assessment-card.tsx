"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion, type Variants } from "framer-motion";
import type { RecruiterAssessmentItem } from "./types";
import styles from "./recruiter.module.css";

const EASE = [0.22, 1, 0.36, 1] as const;

export const itemVariants: Variants = {
  hidden: { opacity: 0, y: 20 },
  show: { opacity: 1, y: 0, transition: { duration: 0.55, ease: EASE } },
};

/**
 * Shared assessment card for both the Recruiter Overview and Assessments Library.
 * Keeps only what is needed to identify and open an assessment; version and
 * engagement details live inside the assessment page itself.
 * Preserves exact archive behavior (`DELETE /api/assessments/:id` + confirm).
 */
export default function AssessmentCard({
  assessment,
}: {
  assessment: RecruiterAssessmentItem;
  isAdmin?: boolean;
  maxVersions?: number;
}) {
  const router = useRouter();
  const reduce = useReducedMotion();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const latest = assessment.versions[0];
  const title = latest?.title ?? "Untitled assessment";
  const isPublished = latest?.state === "PUBLISHED";

  async function archive() {
    const confirmed = window.confirm(
      `Delete "${title}" from the assessment library?\n\nIt will no longer be available to candidates. Existing invitations, attempts, and audit history will be retained.`
    );
    if (!confirmed) return;

    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/assessments/${assessment.id}`, {
        method: "DELETE",
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error ?? "Unable to delete this assessment.");
      }
      router.refresh();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Unable to delete this assessment."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <motion.article
      className={styles.card}
      variants={itemVariants}
      whileHover={reduce ? undefined : { y: -3 }}
    >
      <div className={styles.cardTop}>
        <span className={styles.orgTag}>
          <span className={styles.orgDot} aria-hidden="true">
            {assessment.organizationName.trim()[0]?.toUpperCase() || "O"}
          </span>
          {assessment.organizationName}
        </span>
        <span className={styles.versionCount}>
          {assessment.versions.length}{" "}
          {assessment.versions.length === 1 ? "version" : "versions"}
        </span>
      </div>

      <div className={styles.cardTitleRow}>
        <div>
          <h3 className={styles.cardTitle}>{title}</h3>
          {latest?.jobTitle && <p className={styles.jobRole}>{latest.jobTitle}</p>}
        </div>
        <Link
          className={styles.cardOpenBtn}
          href={`/recruiter/assessments/overview/${assessment.id}`}
          title="Open full assessment overview"
        >
          Open <span aria-hidden="true">↗</span>
        </Link>
      </div>

      {latest && (
        <div className={styles.versionRow}>
          <div className={styles.versionHead}>
            <span className={styles.versionName}>
              Version {latest.version}
              <span
                className={`${styles.stateChip} ${
                  isPublished ? styles.statePublished : styles.stateDraft
                }`}
              >
                {isPublished ? "Published" : "Draft"}
              </span>
            </span>
          </div>
          <div className={styles.versionActions}>
            <Link
              className={styles.actionLink}
              href={`/recruiter/assessments/${latest.id}`}
            >
              {isPublished ? "Manage / Inspect" : "Edit draft"}{" "}
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      )}

      <div className={styles.cardFooter}>
        <button
          type="button"
          className={styles.archiveBtn}
          disabled={busy}
          onClick={archive}
        >
          {busy ? "Archiving…" : "Archive assessment"}
        </button>
      </div>
      {error && (
        <p className={styles.archiveError} role="alert">
          {error}
        </p>
      )}
    </motion.article>
  );
}
