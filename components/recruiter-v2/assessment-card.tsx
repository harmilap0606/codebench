"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence, useReducedMotion, type Variants } from "framer-motion";
import type { RecruiterAssessmentItem } from "./types";
import styles from "./recruiter.module.css";

const EASE = [0.22, 1, 0.36, 1] as const;

export const itemVariants: Variants = {
  hidden: { opacity: 0, y: 20 },
  show: { opacity: 1, y: 0, transition: { duration: 0.55, ease: EASE } },
};

const collapseVariants: Variants = {
  open: { height: "auto", opacity: 1, transition: { duration: 0.3, ease: EASE } },
  closed: { height: 0, opacity: 0, transition: { duration: 0.25, ease: EASE } },
};

/**
 * Shared assessment card for both the Recruiter Overview and Assessments Library.
 * Preserves exact archive behavior (`DELETE /api/assessments/:id` + confirm).
 */
export default function AssessmentCard({
  assessment,
  isAdmin,
  maxVersions,
}: {
  assessment: RecruiterAssessmentItem;
  isAdmin: boolean;
  maxVersions?: number;
}) {
  const router = useRouter();
  const reduce = useReducedMotion();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Collapse all versions except the first (latest) by default
  const [expanded, setExpanded] = useState(false);

  const latest = assessment.versions[0];
  const title = latest?.title ?? "Untitled assessment";
  const shownVersions = maxVersions
    ? assessment.versions.slice(0, maxVersions)
    : assessment.versions;

  const topVersion = shownVersions[0];
  const olderVersions = shownVersions.slice(1);
  const hasOlder = olderVersions.length > 0;

  // Per-assessment KPI counts
  const publishedVersions = assessment.versions.filter((v) => v.state === "PUBLISHED").length;
  const draftVersions = assessment.versions.filter((v) => v.state === "DRAFT").length;
  const totalInvitations = assessment.versions.reduce((s, v) => s + v.invitationCount, 0);
  const totalAttempts = assessment.versions.reduce((s, v) => s + v.attemptCount, 0);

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
      {/* ── Top row: org tag + version count ── */}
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

      {/* ── Title row: bold name + Open ↗ button ── */}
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

      {/* ── Per-assessment mini KPI chips ── */}
      <div className={styles.cardKpis}>
        <span className={styles.kpiChip}>
          <span className={styles.kpiChipDot} data-state="published" />
          {publishedVersions} published
        </span>
        <span className={styles.kpiChip}>
          <span className={styles.kpiChipDot} data-state="draft" />
          {draftVersions} draft{draftVersions !== 1 ? "s" : ""}
        </span>
        <span className={styles.kpiChip}>
          ✉ {totalInvitations} invited
        </span>
        <span className={styles.kpiChip}>
          ◷ {totalAttempts} attempt{totalAttempts !== 1 ? "s" : ""}
        </span>
      </div>

      {/* ── Version list (always show latest, older versions collapsible) ── */}
      <div className={styles.versionList}>
        {/* Always show the latest version */}
        {topVersion && <VersionRow v={topVersion} isAdmin={isAdmin} />}

        {/* Older versions — collapsible */}
        {hasOlder && (
          <>
            {/* Animated collapse */}
            <motion.div
              style={{ overflow: "hidden" }}
              initial={false}
              animate={expanded ? "open" : "closed"}
              variants={reduce ? undefined : collapseVariants}
            >
              <div className={styles.olderVersions}>
                {olderVersions.map((v) => (
                  <VersionRow key={v.id} v={v} isAdmin={isAdmin} />
                ))}
              </div>
            </motion.div>

            {/* Toggle button */}
            <button
              type="button"
              className={styles.collapseBtn}
              onClick={() => setExpanded((x) => !x)}
              aria-expanded={expanded}
            >
              {expanded
                ? `Hide older versions ↑`
                : `Show ${olderVersions.length} older version${olderVersions.length !== 1 ? "s" : ""} ↓`}
            </button>
          </>
        )}
      </div>

      <div className={styles.cardFooter}>
        <span className={styles.updatedAt}>
          {maxVersions && assessment.versions.length > maxVersions
            ? `+${assessment.versions.length - maxVersions} older version(s)`
            : `Latest: v${latest?.version ?? 1}`}
        </span>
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

/** Extracted so both the top row and collapsed rows share the same markup */
function VersionRow({
  v,
  isAdmin,
}: {
  v: RecruiterAssessmentItem["versions"][number];
  isAdmin: boolean;
}) {
  const isPublished = v.state === "PUBLISHED";
  return (
    <div className={styles.versionRow} key={v.id}>
      <div className={styles.versionHead}>
        <span className={styles.versionName}>
          Version {v.version}
          <span
            className={`${styles.stateChip} ${
              isPublished ? styles.statePublished : styles.stateDraft
            }`}
          >
            {isPublished ? "Published" : "Draft"}
          </span>
        </span>
        <span className={styles.updatedAt}>{v.updatedAt}</span>
      </div>

      <div className={styles.versionMeta}>
        <span>{v.questionCount} Qs</span>
        <span>·</span>
        <span>{v.durationMinutes} min</span>
        <span>·</span>
        <span>{v.targetMarks} marks</span>
        {isPublished && (
          <>
            <span>·</span>
            <span>{v.invitationCount} invited</span>
            <span>·</span>
            <span>{v.attemptCount} attempts</span>
          </>
        )}
      </div>

      <div className={styles.versionActions}>
        <Link
          className={styles.actionLink}
          href={`/recruiter/assessments/${v.id}`}
        >
          {isPublished ? "Manage / Inspect" : "Edit draft"}{" "}
          <span aria-hidden="true">→</span>
        </Link>
        {isPublished && (
          <>
            <Link
              className={styles.actionMuted}
              href={`/recruiter/assessments/${v.id}/results`}
            >
              Results
            </Link>
            {!isAdmin && (
              <Link
                className={styles.actionMuted}
                href={`/recruiter/assessments/${v.id}/leaderboard`}
              >
                Leaderboard
              </Link>
            )}
          </>
        )}
      </div>
    </div>
  );
}

