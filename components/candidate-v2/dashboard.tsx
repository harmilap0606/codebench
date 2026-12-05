"use client";

import Link from "next/link";
import { motion, useReducedMotion, type Variants } from "framer-motion";
import PillButton from "@/components/landing-v2/pill-button";
import styles from "./dashboard.module.css";

const EASE = [0.22, 1, 0.36, 1] as const;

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

const container: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.08, delayChildren: 0.05 } } };
const item: Variants = { hidden: { opacity: 0, y: 22 }, show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: EASE } } };

const ClockIcon = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>;
const MarksIcon = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l4 4 10-10" /></svg>;
const PlayIcon = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 3l14 9-14 9V3z" /></svg>;

function statusLabel(state: string | null): { text: string; color: string; bg: string } {
  switch (state) {
    case "IN_PROGRESS":
      return { text: "In Progress", color: "#2563eb", bg: "color-mix(in srgb, #3b82f6 14%, transparent)" };
    case "SUBMITTED":
      return { text: "Submitted", color: "var(--green-ink)", bg: "color-mix(in srgb, var(--green) 14%, transparent)" };
    case "EXPIRED":
      return { text: "Expired", color: "#b45309", bg: "color-mix(in srgb, #f59e0b 14%, transparent)" };
    default:
      return { text: "Not Started", color: "var(--text-soft)", bg: "var(--surface-2)" };
  }
}

/** Candidate dashboard. Plain data in, animated cards out; links and wording follow the original page. */
export default function Dashboard({ name, assignments }: { name: string; assignments: AssignmentRow[] }) {
  const reduce = useReducedMotion();
  const first = name.trim().split(/\s+/)[0] || "there";
  const inProgress = assignments.filter(a => a.attemptState === "IN_PROGRESS");

  return (
    <motion.div variants={container} initial={reduce ? false : "hidden"} animate="show">
      <motion.header className={styles.head} variants={item}>
        <p className={styles.eyebrow}>Candidate workspace</p>
        <h1>Welcome back, {first}</h1>
        <p className={styles.sub}>Show how you think, not just what you know. An assessment timer only starts when you choose to begin.</p>
      </motion.header>

      {/* Resume Banner for In-Progress Attempts */}
      {inProgress.length > 0 && (
        <motion.section className={styles.resumeBanner} variants={item} aria-label="Resume in-progress assessment">
          <div className={styles.resumeLeft}>
            <span className={styles.resumePulse} />
            <div>
              <strong>You have {inProgress.length === 1 ? "an assessment" : `${inProgress.length} assessments`} in progress</strong>
              <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--text-soft)" }}>
                {inProgress.length === 1
                  ? `"${inProgress[0].title}" — the server timer is running.`
                  : "Server timers are running. Resume before the deadline."}
              </p>
            </div>
          </div>
          {inProgress.length === 1 && inProgress[0].attemptId && (
            <Link href={`/candidate/attempts/${inProgress[0].attemptId}`} className={styles.resumeBtn}>
              <PlayIcon /> Resume now
            </Link>
          )}
        </motion.section>
      )}

      <section className={styles.row} aria-label="Candidate workspace summary">
        <motion.article className={styles.practice} variants={item}>
          <div>
            <h2>Warm up in the practice workspace</h2>
            <p>Write and run code in a blank editor with your own input.</p>
          </div>
          <PillButton href="/practice/workspace" variant="dark">Open practice workspace</PillButton>
        </motion.article>

        <motion.article className={styles.stat} variants={item}>
          <span className={styles.statLabel}>Accepted assignments</span>
          <strong className={styles.statValue}>{assignments.length.toString().padStart(2, "0")}</strong>
          <span className={styles.statDetail}>Assessments you have explicitly accepted. Review details before starting a timed attempt.</span>
        </motion.article>
      </section>

      <motion.div className={styles.sectionHead} variants={item}>
        <h2>Your assignments</h2>
        <p>Only invitations you accepted appear in this list.</p>
      </motion.div>

      {assignments.length ? (
        <section className={styles.grid} aria-label="Accepted assignments">
          {assignments.map((a) => {
            const st = statusLabel(a.attemptState);
            const hasAttempt = a.attemptId !== null;
            return (
              <motion.article key={a.id} className={styles.card} variants={item} whileHover={reduce ? undefined : { y: -4 }}>
                <div className={styles.cardTop}>
                  <span className={styles.chip} style={{ background: st.bg, color: st.color }}>{st.text}</span>
                  <span className={styles.version}>Version {a.version}</span>
                </div>
                <h3>{a.title}</h3>
                <p className={styles.org}><span className={styles.orgDot} aria-hidden="true">{a.organization.trim()[0]?.toUpperCase()}</span>{a.organization}</p>
                <div className={styles.meta}>
                  <span><ClockIcon /> {a.minutes} minutes</span>
                  <span><MarksIcon /> {a.marks} marks</span>
                </div>
                {a.attemptState === "IN_PROGRESS" && a.attemptId ? (
                  <Link className={styles.action} href={`/candidate/attempts/${a.attemptId}`}>
                    Resume attempt <span aria-hidden="true">→</span>
                  </Link>
                ) : hasAttempt && a.attemptId ? (
                  <Link className={styles.action} href={`/candidate/attempts/${a.attemptId}`}>
                    View submission <span aria-hidden="true">→</span>
                  </Link>
                ) : (
                  <Link className={styles.action} href={`/candidate/assignments/${a.id}`}>
                    Review assignment <span aria-hidden="true">→</span>
                  </Link>
                )}
              </motion.article>
            );
          })}
        </section>
      ) : (
        <motion.section className={styles.empty} variants={item}>
          <span className={styles.emptyMark} aria-hidden="true">↗</span>
          <h3>No accepted assignments yet</h3>
          <p>When an organization invites you, sign in with the invited email address and explicitly accept the invitation. You can try the coding workspace while you wait.</p>
          <PillButton href="/practice/workspace" variant="dark">Open the code editor</PillButton>
        </motion.section>
      )}

      <motion.p className={styles.notice} variants={item}>
        Opening an assignment does not start its timer. Once started, answers save to your attempt and lock on final submission or the server deadline. Results follow the assessment&apos;s published visibility setting.
      </motion.p>
    </motion.div>
  );
}
