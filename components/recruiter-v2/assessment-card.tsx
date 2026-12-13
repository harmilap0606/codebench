"use client";

import { useState, type MouseEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion, type Variants } from "framer-motion";
import type { RecruiterAssessmentItem } from "./types";
import styles from "./recruiter.module.css";

const EASE = [0.16, 1, 0.3, 1] as const;

export const itemVariants: Variants = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.4, ease: EASE } },
};

/**
 * Architectural assessment card shared across the Recruiter Overview and Assessments Library.
 * Flattens nested boxes into hairline-separated metadata and action rows while preserving
 * exact archive behavior (`DELETE /api/assessments/:id`).
 */
export default function AssessmentCard({
  assessment,
  onNavigate,
}: {
  assessment: RecruiterAssessmentItem;
  isAdmin?: boolean;
  maxVersions?: number;
  onNavigate?: (href: string) => boolean;
}) {
  const router = useRouter();
  const reduce = useReducedMotion();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const latest = assessment.versions[0];
  const title = latest?.title ?? "Untitled assessment";
  const isPublished = latest?.state === "PUBLISHED";

  function handleLink(e: MouseEvent<HTMLAnchorElement>, href: string) {
    if (onNavigate && onNavigate(href)) {
      e.preventDefault();
    }
  }

  async function archive() {
    if (onNavigate) return;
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
      whileHover={reduce ? undefined : { y: -2 }}
    >
      <div className={styles.cardBody}>
        <div className={styles.cardTop}>
          <span className={styles.orgTag}>
            <span className={styles.orgDot} aria-hidden="true">
              {assessment.organizationName.trim()[0]?.toUpperCase() || "O"}
            </span>
            <span className={styles.orgName}>{assessment.organizationName}</span>
            {latest && (
              <>
                <span className={styles.sep} aria-hidden="true">
                  ·
                </span>
                <span className={styles.versionMono}>v{latest.version}</span>
              </>
            )}
          </span>
          {latest && (
            <span
              className={`${styles.stateLabel} ${
                isPublished ? styles.statePublished : styles.stateDraft
              }`}
            >
              {isPublished ? "Published" : "Draft"}
            </span>
          )}
        </div>

        <div className={styles.cardHeading}>
          <h3 className={styles.cardTitle}>{title}</h3>
          {latest?.jobTitle && <p className={styles.jobRole}>{latest.jobTitle}</p>}
        </div>
      </div>

      {latest && (
        <dl className={styles.cardSpecs}>
          <div className={styles.cardSpecCell}>
            <dt>Questions</dt>
            <dd>{latest.questionCount}</dd>
          </div>
          <div className={styles.cardSpecCell}>
            <dt>Invited</dt>
            <dd>{latest.invitationCount}</dd>
          </div>
          <div className={styles.cardSpecCell}>
            <dt>Attempts</dt>
            <dd>{latest.attemptCount}</dd>
          </div>
        </dl>
      )}

      <div className={styles.cardFooter}>
        <div className={styles.cardFooterLinks}>
          <Link
            className={styles.actionPrimary}
            href={`/recruiter/assessments/overview/${assessment.id}`}
            onClick={(e) =>
              handleLink(e, `/recruiter/assessments/overview/${assessment.id}`)
            }
          >
            Overview <span aria-hidden="true">↗</span>
          </Link>
          {latest && (
            <Link
              className={styles.actionSecondary}
              href={`/recruiter/assessments/${latest.id}`}
              onClick={(e) => handleLink(e, `/recruiter/assessments/${latest.id}`)}
            >
              {isPublished ? "Manage" : "Edit draft"}
            </Link>
          )}
          {latest && isPublished && onNavigate && (
            <Link
              className={styles.actionSecondary}
              href={`/recruiter/assessments/${latest.id}/invitations`}
              onClick={(e) =>
                handleLink(e, `/recruiter/assessments/${latest.id}/invitations`)
              }
            >
              Invite
            </Link>
          )}
        </div>

        <button
          type="button"
          className={styles.archiveBtn}
          disabled={busy}
          onClick={archive}
        >
          {busy ? "Archiving…" : "Archive"}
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
