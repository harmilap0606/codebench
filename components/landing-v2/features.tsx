"use client";

import { useState } from "react";
import { AnimatePresence, motion, type Variants } from "framer-motion";
import styles from "./features.module.css";

const EASE = [0.22, 1, 0.36, 1] as const;

/** Tiny line icons: `main` is drawn in the text color, `accent` in green. */
const ICONS = {
  edit:     { main: "M8 32 L10 26 L26 10 L30 14 L14 30 Z", accent: "M22 14 L26 18" },
  validate: { main: "M20 6 L32 11 V20 C32 28 26 33 20 35 C14 33 8 28 8 20 V11 Z", accent: "M14 20 L19 25 L27 15" },
  eye:      { main: "M4 20 C9 11 15 8 20 8 C25 8 31 11 36 20 C31 29 25 32 20 32 C15 32 9 29 4 20 Z", accent: "M16 20 a4 4 0 1 0 8 0 a4 4 0 1 0 -8 0" },
  mail:     { main: "M6 10 H34 V30 H6 Z", accent: "M6 10 L20 21 L34 10" },
  results:  { main: "M8 8 H32 V32 H8 Z", accent: "M13 27 V21 M20 27 V14 M27 27 V18" },
  archive:  { main: "M6 10 H34 V16 H6 Z M8 16 V32 H32 V16", accent: "M16 22 H24" },
  code:     { main: "M6 8 H34 V32 H6 Z M6 14 H34", accent: "M14 21 L11 24 L14 27 M26 21 L29 24 L26 27" },
  run:      { main: "M6 20 a14 14 0 1 0 28 0 a14 14 0 1 0 -28 0", accent: "M17 14 L27 20 L17 26 Z" },
  save:     { main: "M8 6 H27 L32 11 V34 H8 Z", accent: "M13 34 V24 H27 V34 M14 6 V13 H24 V6" },
  clock:    { main: "M6 20 a14 14 0 1 0 28 0 a14 14 0 1 0 -28 0", accent: "M20 12 V20 L26 24" },
  terminal: { main: "M5 8 H35 V32 H5 Z", accent: "M11 16 L17 21 L11 26 M21 27 H29" },
  check:    { main: "M6 20 a14 14 0 1 0 28 0 a14 14 0 1 0 -28 0", accent: "M13 21 L18 26 L27 15" },
  building: { main: "M8 34 V8 H24 V34 M24 16 H32 V34 M4 34 H36", accent: "M13 14 H19 M13 20 H19 M13 26 H19" },
  lock:     { main: "M10 18 H30 V34 H10 Z", accent: "M14 18 V13 a6 6 0 0 1 12 0 V18" },
  doc:      { main: "M10 6 H25 L31 12 V34 H10 Z", accent: "M16 20 H25 M16 26 H25" },
  user:     { main: "M14 12 a6 6 0 1 0 12 0 a6 6 0 1 0 -12 0 M8 34 C8 26 13 22 20 22 C27 22 32 26 32 34", accent: "M24 30 L27 33 L33 26" },
  history:  { main: "M8 8 H32 V32 H8 Z", accent: "M14 15 H26 M14 20 H26 M14 25 H20" },
  bolt:     { main: "M22 4 L8 22 H19 L17 36 L32 16 H21 Z", accent: "M14 22 H19" },
  trophy:   { main: "M12 6 H28 V16 a8 8 0 0 1 -16 0 Z M12 10 H6 V14 a6 6 0 0 0 6 6 M28 10 H34 V14 a6 6 0 0 1 -6 6", accent: "M20 24 V31 M14 34 H26" },
  sandbox:  { main: "M20 5 L33 12 V28 L20 35 L7 28 V12 Z", accent: "M7 12 L20 19 L33 12 M20 19 V35" },
} as const;

type Icon = keyof typeof ICONS;
type Feature = { icon: Icon; title: string; text: string };

const TABS = [
  { id: "recruiters", label: "For recruiters" },
  { id: "candidates", label: "For candidates" },
  { id: "platform", label: "Platform" },
] as const;
type TabId = (typeof TABS)[number]["id"];

const FEATURES: Record<TabId, Feature[]> = {
  recruiters: [
    { icon: "edit", title: "Write your own questions", text: "Author coding and multiple-choice questions by hand, with test cases for the coding ones." },
    { icon: "bolt", title: "AI-assisted drafts", text: "Where AI generation is set up, turn a typed or dictated brief into a full draft. You review it, and it still goes through validation." },
    { icon: "validate", title: "Validate and preview", text: "Run the validation workflow on a draft and check the candidate-safe preview before it can be published." },
    { icon: "mail", title: "Single-use invitations", text: "Invite candidates by email with links that work once. Resend or revoke when you need to." },
    { icon: "trophy", title: "Results and leaderboard", text: "Review attempts, then compare candidates on the same published version, with audited score overrides." },
    { icon: "archive", title: "Records stay on file", text: "Deleting an assessment archives it. Its invitations, attempts and audit history are kept." },
  ],
  candidates: [
    { icon: "code", title: "A real code editor", text: "Write in the Monaco editor, the same editor that powers VS Code, in the languages the assessment allows." },
    { icon: "run", title: "Run sample cases", text: "Try your solution against the visible sample cases before you submit it." },
    { icon: "save", title: "Drafts that stay put", text: "Your code is saved per language, so you can pick up where you left off." },
    { icon: "clock", title: "Timed assessments", text: "Assigned assessments run on a timer, and your answers save as you go." },
    { icon: "terminal", title: "A blank practice editor", text: "Write and run code with your own input, outside any assessment. Practice never affects scores." },
    { icon: "check", title: "See your result", text: "After you submit, view your result for the attempt." },
  ],
  platform: [
    { icon: "building", title: "Organizations", text: "Admins manage organizations and decide which recruiters have access." },
    { icon: "lock", title: "Role-based access", text: "Candidate, recruiter and admin areas are kept separate, with checks on the server." },
    { icon: "doc", title: "Private grading data", text: "Hidden grading fixtures stay out of the public practice pages." },
    { icon: "user", title: "Verified accounts", text: "New accounts confirm their email with a one-time link." },
    { icon: "history", title: "Audit history", text: "Administrative activity is recorded, so changes can be traced." },
    { icon: "sandbox", title: "Isolated execution", text: "Candidate code goes to a separate execution service, never the app server." },
  ],
};

const cardV: Variants = {
  hidden: { opacity: 0, y: 28 },
  show: (i: number) => ({ opacity: 1, y: 0, transition: { duration: 0.7, ease: EASE, delay: (i % 3) * 0.09 } }),
};
const pathV: Variants = {
  hidden: { pathLength: 0 },
  show: (d: number) => ({ pathLength: 1, transition: { duration: 0.9, ease: EASE, delay: d } }),
};

function Card({ f, i }: { f: Feature; i: number }) {
  const icon = ICONS[f.icon];
  return (
    <motion.article className={styles.card} custom={i} variants={cardV}
      initial="hidden" whileInView="show" viewport={{ once: true, margin: "0px 0px -70px 0px" }}
      whileHover={{ y: -4 }}>
      <span className={styles.icon}>
        <svg viewBox="0 0 40 40" width="36" height="36" fill="none" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <motion.path d={icon.main} stroke="var(--text)" variants={pathV} custom={0.15 + (i % 3) * 0.09} />
          <motion.path d={icon.accent} stroke="var(--green)" variants={pathV} custom={0.5 + (i % 3) * 0.09} />
        </svg>
      </span>
      <h3 className={styles.cardTitle}>{f.title}</h3>
      <p className={styles.cardText}>{f.text}</p>
    </motion.article>
  );
}

/**
 * Features: a segmented switch (recruiters / candidates / platform) and a card grid.
 * Cards rise in and their icons draw themselves as they scroll into view; switching tabs replays it.
 */
export default function Features() {
  const [tab, setTab] = useState<TabId>("recruiters");

  return (
    <section className={styles.section} id="features">
      <div className={styles.head}>
        <p className={styles.eyebrow}>Features</p>
        <h2 className={styles.title}>Built for both sides of a coding assessment</h2>
        <p className={styles.sub}>What recruiters get, what candidates get, and what keeps it all in order.</p>

        <div className={styles.tabs} role="tablist" aria-label="Feature groups">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id}
              className={styles.tab} data-active={tab === t.id} onClick={() => setTab(t.id)}>
              {tab === t.id && (
                <motion.span layoutId="features-pill" className={styles.pill}
                  transition={{ type: "spring", stiffness: 420, damping: 36 }} />
              )}
              <span className={styles.tabLabel}>{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      <AnimatePresence mode="wait">
        <motion.div key={tab} className={styles.grid} role="tabpanel"
          initial={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
          {FEATURES[tab].map((f, i) => <Card key={f.title} f={f} i={i} />)}
        </motion.div>
      </AnimatePresence>
    </section>
  );
}
