"use client";

import type { MouseEvent } from "react";
import Link from "next/link";
import { motion, useReducedMotion, type Variants } from "framer-motion";
import AssessmentCard, { itemVariants } from "./assessment-card";
import type { RecruiterAssessmentItem, RecruiterMembershipItem } from "./types";
import styles from "./recruiter.module.css";

const MotionLink = motion.create(Link);

const container: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.05, delayChildren: 0.03 } },
};

export default function RecruiterDashboard({
  name,
  isAdmin,
  memberships,
  assessments,
  onNavigate,
}: {
  name: string;
  isAdmin: boolean;
  memberships: RecruiterMembershipItem[];
  assessments: RecruiterAssessmentItem[];
  onNavigate?: (href: string) => boolean;
}) {
  const reduce = useReducedMotion();
  const first = name.trim().split(/\s+/)[0] || "there";

  const allVersions = assessments.flatMap((a) => a.versions);
  const publishedCount = allVersions.filter((v) => v.state === "PUBLISHED").length;
  const draftCount = allVersions.length - publishedCount;
  const invitationsSent = allVersions.reduce((sum, v) => sum + v.invitationCount, 0);
  const attemptsTotal = allVersions.reduce((sum, v) => sum + v.attemptCount, 0);

  const recent = assessments.slice(0, 6);

  function handleLink(e: MouseEvent<HTMLAnchorElement>, href: string) {
    if (onNavigate && onNavigate(href)) {
      e.preventDefault();
    }
  }

  return (
    <motion.div
      variants={container}
      initial={reduce ? false : "hidden"}
      animate="show"
    >
      <motion.header className={styles.head} variants={itemVariants}>
        <div>
          <p className={styles.eyebrow}>Recruiter workspace</p>
          <h1>Welcome back, {first}</h1>
          <p className={styles.sub}>
            Shape role-specific coding and MCQ evaluations, validate them before
            publishing, and review candidate results tied to the exact version
            you shared.
          </p>
        </div>

        <div className={styles.headActions}>
          {!isAdmin && (
            <Link
              href="/recruiter/assessments/new"
              className={styles.primaryCta}
              onClick={(e) => handleLink(e, "/recruiter/assessments/new")}
            >
              <span>Create assessment</span>
              <span aria-hidden="true">+</span>
            </Link>
          )}
        </div>
      </motion.header>

      {/* Unified 4-column Architectural KPI Ledger */}
      <section className={styles.kpiLedger} aria-label="Recruiter metrics summary">
        <MotionLink
          href="/recruiter/assessments"
          className={`${styles.kpiCell} ${styles.kpiCellHighlight}`}
          variants={itemVariants}
          onClick={(e) => handleLink(e, "/recruiter/assessments")}
        >
          <span className={styles.kpiLabel}>Published versions</span>
          <strong className={styles.kpiValue}>
            {publishedCount.toString().padStart(2, "0")}
          </strong>
          <span className={styles.kpiDetail}>
            Immutable versions ready for candidate invitations
          </span>
        </MotionLink>

        <MotionLink
          href="/recruiter/assessments?filter=drafts"
          className={styles.kpiCell}
          variants={itemVariants}
          onClick={(e) => handleLink(e, "/recruiter/assessments?filter=drafts")}
        >
          <span className={styles.kpiLabel}>Active drafts</span>
          <strong className={styles.kpiValue}>
            {draftCount.toString().padStart(2, "0")}
          </strong>
          <span className={styles.kpiDetail}>
            Private editable drafts awaiting validation
          </span>
        </MotionLink>

        <MotionLink
          href="/recruiter/assessments"
          className={styles.kpiCell}
          variants={itemVariants}
          onClick={(e) => handleLink(e, "/recruiter/assessments")}
        >
          <span className={styles.kpiLabel}>Invitations sent</span>
          <strong className={styles.kpiValue}>
            {invitationsSent.toString().padStart(2, "0")}
          </strong>
          <span className={styles.kpiDetail}>
            Across all your published assessment versions
          </span>
        </MotionLink>

        <MotionLink
          href="/recruiter/assessments?filter=published"
          className={styles.kpiCell}
          variants={itemVariants}
          onClick={(e) => handleLink(e, "/recruiter/assessments?filter=published")}
        >
          <span className={styles.kpiLabel}>Candidate attempts</span>
          <strong className={styles.kpiValue}>
            {attemptsTotal.toString().padStart(2, "0")}
          </strong>
          <span className={styles.kpiDetail}>
            In-progress, submitted, and expired attempts
          </span>
        </MotionLink>
      </section>

      {/* Recent Assessments */}
      <motion.div className={styles.sectionHead} variants={itemVariants}>
        <div>
          <h2>Recent assessments</h2>
          <p>Your latest organization-scoped drafts and published evaluations.</p>
        </div>
        <Link
          href="/recruiter/assessments"
          className={styles.sectionLink}
          onClick={(e) => handleLink(e, "/recruiter/assessments")}
        >
          View all assessments ({assessments.length}) →
        </Link>
      </motion.div>

      {recent.length ? (
        <section className={styles.grid} aria-label="Recent assessments">
          {recent.map((assessment) => (
            <AssessmentCard
              key={assessment.id}
              assessment={assessment}
              isAdmin={isAdmin}
              maxVersions={2}
              onNavigate={onNavigate}
            />
          ))}
        </section>
      ) : (
        <motion.section className={styles.empty} variants={itemVariants}>
          <h3>Your assessment library starts here</h3>
          <p>
            Create a role-specific draft, add coding or MCQ questions, and run
            validation before publishing an immutable version.
          </p>
          {!isAdmin && (
            <Link
              href="/recruiter/assessments/new"
              className={styles.primaryCta}
              onClick={(e) => handleLink(e, "/recruiter/assessments/new")}
            >
              Create your first assessment →
            </Link>
          )}
        </motion.section>
      )}

      {/* Organizations */}
      <motion.div className={styles.sectionHead} variants={itemVariants}>
        <div>
          <h2>Your organizations ({memberships.length})</h2>
          <p>Private work stays scoped to your active recruiter grants.</p>
        </div>
      </motion.div>

      <section className={styles.orgGrid} aria-label="Organizations">
        {memberships.map((m) => (
          <motion.article
            key={m.id}
            className={styles.orgCard}
            variants={itemVariants}
          >
            <div className={styles.orgCardTop}>
              <span className={`${styles.stateLabel} ${styles.statePublished}`}>
                Recruiter access
              </span>
              <span className={styles.versionMono}>Active</span>
            </div>
            <h3>{m.organizationName}</h3>
            <p>
              Create and manage assessments you own in this organization. Other
              recruiters&apos; private drafts remain private.
            </p>
            <div className={styles.orgCardFooter}>
              <Link
                className={styles.actionPrimary}
                href="/recruiter/assessments"
                onClick={(e) => handleLink(e, "/recruiter/assessments")}
              >
                Open assessments <span aria-hidden="true">→</span>
              </Link>
            </div>
          </motion.article>
        ))}
      </section>

      <motion.p className={styles.notice} variants={itemVariants}>
        Published assessments are immutable versions. Candidate invitations bind
        to a specific published version, and opening an invitation does not
        accept it or start an attempt.
      </motion.p>
    </motion.div>
  );
}
