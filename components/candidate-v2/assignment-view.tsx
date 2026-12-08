"use client";

import Link from "next/link";
import { motion, useReducedMotion, type Variants } from "framer-motion";
import StartCard from "./start-card";
import styles from "./assignment.module.css";

const EASE = [0.22, 1, 0.36, 1] as const;

export type AssignmentDetails = {
  invitationId: string;
  title: string;
  organization: string;
  version: number;
  minutes: number;
  marks: string;
  opensAt: string | null;
  closesAt: string | null;
  languages: string[];
};

const container: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.08, delayChildren: 0.05 } } };
const item: Variants = { hidden: { opacity: 0, y: 22 }, show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: EASE } } };

const s = { fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const IconOpen = () => <svg width="18" height="18" viewBox="0 0 24 24" {...s}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>;
const IconClose = () => <svg width="18" height="18" viewBox="0 0 24 24" {...s}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4M10 14l4 4M14 14l-4 4" /></svg>;
const IconCode = () => <svg width="18" height="18" viewBox="0 0 24 24" {...s}><path d="M8 7l-5 5 5 5M16 7l5 5-5 5" /></svg>;
const IconOnce = () => <svg width="18" height="18" viewBox="0 0 24 24" {...s}><circle cx="12" cy="12" r="9" /><path d="M10 9l2-1.5V16" /></svg>;
const IconLock = () => <svg width="18" height="18" viewBox="0 0 24 24" {...s}><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>;

/** Assignment details on the left, a sticky start card on the right. Plain data in, nothing fetched here. */
export default function AssignmentView(d: AssignmentDetails) {
  const reduce = useReducedMotion();

  return (
    <motion.div variants={container} initial={reduce ? false : "hidden"} animate="show">
      <motion.div variants={item}>
        <Link href="/candidate" className={styles.back}><span aria-hidden="true">←</span> Your assignments</Link>
      </motion.div>

      <motion.header className={styles.head} variants={item}>
        <p className={styles.eyebrow}>Accepted assessment · {d.organization}</p>
        <h1>{d.title}</h1>
        <p className={styles.sub}>Review the requirements and timing below. Opening this page does not start your timer.</p>
        <span className={styles.version}>Published version {d.version}</span>
      </motion.header>

      <div className={styles.layout}>
        <div className={styles.main}>
          <section className={styles.stats} aria-label="Assessment details">
            <motion.article className={styles.stat} variants={item}>
              <span className={styles.statLabel}>Time limit</span>
              <strong className={styles.statValue}>{d.minutes}<small> min</small></strong>
              <span className={styles.statDetail}>The server timer continues if you leave this page</span>
            </motion.article>
            <motion.article className={styles.stat} variants={item}>
              <span className={styles.statLabel}>Maximum marks</span>
              <strong className={styles.statValue}>{d.marks}</strong>
              <span className={styles.statDetail}>Scoring follows the published assessment rules</span>
            </motion.article>
          </section>

          <motion.section className={styles.panel} variants={item}>
            <h2>Before you begin</h2>
            <p className={styles.panelSub}>Take a moment to check the assessment conditions.</p>
            <dl className={styles.details}>
              {d.opensAt && <div><dt><IconOpen />Opens (UTC)</dt><dd>{d.opensAt}</dd></div>}
              {d.closesAt && <div><dt><IconClose />Closes (UTC)</dt><dd>{d.closesAt}</dd></div>}
              <div><dt><IconCode />Languages</dt><dd className={styles.langs}>{d.languages.map(l => <span key={l}>{l}</span>)}</dd></div>
              <div><dt><IconOnce />Attempts</dt><dd>One per published version</dd></div>
            </dl>
            <p className={styles.privacy}><IconLock />Questions are delivered only after an authorized attempt starts. Answer keys, hidden tests, and reference solutions remain private.</p>
          </motion.section>
        </div>

        <motion.aside className={styles.side} variants={item}>
          <StartCard invitationId={d.invitationId} />
        </motion.aside>
      </div>
    </motion.div>
  );
}
