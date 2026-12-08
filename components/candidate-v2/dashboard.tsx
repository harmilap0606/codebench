"use client";

import type { MouseEvent } from "react";
import Link from "next/link";
import { motion, useReducedMotion, type Variants } from "framer-motion";
import styles from "./dashboard.module.css";

const EASE = [0.16, 1, 0.3, 1] as const;

export type AssignmentRow = {
  id: string;
  title: string;
  organization: string;
  version: number;
  minutes: number;
  marks: string;
  attemptId: string | null;
  attemptState: string | null;
};

const container: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.05, delayChildren: 0.03 } },
};
const item: Variants = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.4, ease: EASE } },
};

function statusLabel(state: string | null): { text: string; tone: "active" | "done" | "warn" | "idle" } {
  switch (state) {
    case "IN_PROGRESS":
      return { text: "In progress", tone: "active" };
    case "SUBMITTED":
      return { text: "Submitted", tone: "done" };
    case "EXPIRED":
      return { text: "Expired", tone: "warn" };
    default:
      return { text: "Not started", tone: "idle" };
  }
}

/** Candidate dashboard — architectural workspace layout with structured spec cards and zero pill clutter. */
export default function Dashboard({
  name,
  assignments,
  onNavigate,
}: {
  name: string;
  assignments: AssignmentRow[];
  onNavigate?: (href: string) => boolean;
}) {
  const reduce = useReducedMotion();
  const first = name.trim().split(/\s+/)[0] || "there";
  const inProgress = assignments.filter((a) => a.attemptState === "IN_PROGRESS");
  const submitted = assignments.filter((a) => a.attemptState === "SUBMITTED");

  function handleLink(e: MouseEvent<HTMLAnchorElement>, href: string) {
    if (onNavigate && onNavigate(href)) {
      e.preventDefault();
    }
  }

  return (
    <motion.div variants={container} initial={reduce ? false : "hidden"} animate="show">
      {/* Split Architectural Page Header + Ledger Strip */}
      <motion.header className={styles.head} variants={item}>
        <div className={styles.headCopy}>
          <p className={styles.eyebrow}>Candidate workspace</p>
          <h1>Welcome back, {first}</h1>
          <p className={styles.sub}>
            Show how you think, not just what you know. An assessment timer only starts when you
            explicitly choose to begin.
          </p>
        </div>

        <dl className={styles.summaryRail} aria-label="Assignment summary">
          <div className={styles.summaryCell}>
            <dt>Accepted</dt>
            <dd>{assignments.length.toString().padStart(2, "0")}</dd>
          </div>
          <div className={styles.summaryCell}>
            <dt>In progress</dt>
            <dd className={inProgress.length > 0 ? styles.summaryAccent : undefined}>
              {inProgress.length.toString().padStart(2, "0")}
            </dd>
          </div>
          <div className={styles.summaryCell}>
            <dt>Submitted</dt>
            <dd>{submitted.length.toString().padStart(2, "0")}</dd>
          </div>
        </dl>
      </motion.header>

      {/* Active In-Progress Spotlight Bar */}
      {inProgress.length > 0 && (
        <motion.section
          className={styles.resumeBanner}
          variants={item}
          aria-label="Resume in-progress assessment"
        >
          <div className={styles.resumeLeft}>
            <span className={styles.resumeTag}>Active timer</span>
            <div>
              <strong>
                {inProgress.length === 1
                  ? inProgress[0].title
                  : `${inProgress.length} assessments currently in progress`}
              </strong>
              <p className={styles.resumeSub}>
                {inProgress.length === 1
                  ? `${inProgress[0].organization} · Server timer is running until deadline or submission.`
                  : "Server timers continue even when you close the browser. Resume before your deadline."}
              </p>
            </div>
          </div>
          {inProgress.length === 1 && inProgress[0].attemptId && (
            <Link
              href={`/candidate/attempts/${inProgress[0].attemptId}`}
              className={styles.resumeBtn}
              onClick={(e) => handleLink(e, `/candidate/attempts/${inProgress[0].attemptId}`)}
            >
              <span>Resume attempt</span>
              <span aria-hidden="true">→</span>
            </Link>
          )}
        </motion.section>
      )}

      {/* Architectural Obsidian Practice Studio Band */}
      <motion.section className={styles.practiceBand} variants={item} aria-label="Practice workspace">
        <div className={styles.practiceCopy}>
          <span className={styles.practiceEyebrow}>Practice IDE</span>
          <h2>Warm up before the assessment clock begins.</h2>
          <p>
            Write and run code in a private browser editor with custom standard input and drafts
            saved automatically between visits.
          </p>
        </div>
        <div className={styles.practiceActions}>
          <Link
            href="/practice/workspace"
            className={styles.practicePrimaryBtn}
            onClick={(e) => handleLink(e, "/practice/workspace")}
          >
            <span>Open code editor</span>
            <span aria-hidden="true">→</span>
          </Link>
          <Link
            href="/practice"
            className={styles.practiceSecondaryLink}
            onClick={(e) => handleLink(e, "/practice")}
          >
            View practice plans
          </Link>
        </div>
      </motion.section>

      {/* Assignments Section */}
      <motion.div className={styles.sectionHead} variants={item}>
        <div>
          <h2>Your assignments</h2>
          <p>Only invitations you explicitly accepted appear in this list.</p>
        </div>
        <span className={styles.sectionCount}>
          {assignments.length} {assignments.length === 1 ? "assignment" : "assignments"}
        </span>
      </motion.div>

      {assignments.length ? (
        <section className={styles.grid} aria-label="Accepted assignments">
          {assignments.map((a) => {
            const st = statusLabel(a.attemptState);
            const hasAttempt = a.attemptId !== null;
            const actionHref =
              a.attemptState === "IN_PROGRESS" && a.attemptId
                ? `/candidate/attempts/${a.attemptId}`
                : hasAttempt && a.attemptId
                  ? `/candidate/attempts/${a.attemptId}`
                  : `/candidate/assignments/${a.id}`;
            const actionLabel =
              a.attemptState === "IN_PROGRESS" && a.attemptId
                ? "Resume attempt"
                : hasAttempt && a.attemptId
                  ? "View submission"
                  : "Review assignment";

            return (
              <motion.article
                key={a.id}
                className={styles.card}
                variants={item}
                whileHover={reduce ? undefined : { y: -2 }}
              >
                <div className={styles.cardTop}>
                  <span className={styles.orgLine}>
                    <span className={styles.orgMonogram} aria-hidden="true">
                      {a.organization.trim()[0]?.toUpperCase() || "O"}
                    </span>
                    <span className={styles.orgName}>{a.organization}</span>
                    <span className={styles.sep} aria-hidden="true">
                      ·
                    </span>
                    <span className={styles.version}>v{a.version}</span>
                  </span>
                  <span className={styles.statusText} data-tone={st.tone}>
                    {st.text}
                  </span>
                </div>

                <h3 className={styles.cardTitle}>{a.title}</h3>

                <dl className={styles.specRow}>
                  <div className={styles.specCell}>
                    <dt>Time limit</dt>
                    <dd>{a.minutes} min</dd>
                  </div>
                  <div className={styles.specCell}>
                    <dt>Maximum score</dt>
                    <dd>{a.marks} pts</dd>
                  </div>
                </dl>

                <div className={styles.cardFooter}>
                  <Link
                    className={styles.action}
                    href={actionHref}
                    onClick={(e) => handleLink(e, actionHref)}
                  >
                    <span>{actionLabel}</span>
                    <span className={styles.actionArrow} aria-hidden="true">
                      →
                    </span>
                  </Link>
                </div>
              </motion.article>
            );
          })}
        </section>
      ) : (
        <motion.section className={styles.empty} variants={item}>
          <h3>No accepted assignments yet</h3>
          <p>
            When an organization invites you, sign in with the invited email address and explicitly
            accept the invitation. You can warm up in the coding workspace while you wait.
          </p>
          <Link
            href="/practice/workspace"
            className={styles.emptyBtn}
            onClick={(e) => handleLink(e, "/practice/workspace")}
          >
            Open the code editor →
          </Link>
        </motion.section>
      )}

      <motion.p className={styles.notice} variants={item}>
        Opening an assignment does not start its timer. Once started, answers save to your attempt
        and lock on final submission or the server deadline. Results follow the assessment&apos;s
        published visibility setting.
      </motion.p>
    </motion.div>
  );
}
