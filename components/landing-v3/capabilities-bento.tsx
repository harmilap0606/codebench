"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import styles from "./capabilities-bento.module.css";

const EASE = [0.22, 1, 0.36, 1] as const;

type TabId = "candidates" | "recruiters" | "platform";

const TABS: Array<{ id: TabId; label: string }> = [
  { id: "candidates", label: "For candidates" },
  { id: "recruiters", label: "For recruiters" },
  { id: "platform", label: "Platform" },
];

type Item = {
  num: string;
  span: "span7" | "span5" | "span6";
  title: string;
  desc: string;
  meta: string;
  mainPath: string;
  accentPath: string;
};

const DATA: Record<TabId, Item[]> = {
  candidates: [
    {
      num: "01",
      span: "span7",
      title: "Monaco editor built for real coding flow",
      desc: "Practice in Python and JavaScript with custom stdin, instant runs, and per-language drafts that stay saved every time you return.",
      meta: "Free Practice IDE · Persistent drafts · Zero score impact",
      mainPath: "M6 9 H34 V31 H6 Z M6 15 H34",
      accentPath: "M15 21 L11 24 L15 27 M25 21 L29 24 L25 27",
    },
    {
      num: "02",
      span: "span5",
      title: "Multi-file project exams with live terminal",
      desc: "Edit services, components, and tests across real directories inside a calm, distraction-free timed workspace.",
      meta: "Node HTTP · React · Python · Java",
      mainPath: "M5 9 H35 V31 H5 Z",
      accentPath: "M11 17 L17 22 L11 27 M21 27 H29",
    },
    {
      num: "03",
      span: "span5",
      title: "Verify sample tests before submitting",
      desc: "Run public sample suites as you build, watch answers auto-save continuously, and review your attempt outcome once graded.",
      meta: "Live sample checks · Auto-save · Transparent results",
      mainPath: "M20 6 A14 14 0 1 0 20 34 A14 14 0 1 0 20 6 Z",
      accentPath: "M14 20 L18.5 24.5 L27 15.5",
    },
    {
      num: "04",
      span: "span7",
      title: "Judged strictly by deterministic tests",
      desc: "Your code is evaluated inside an isolated execution runner against real test suites—never scored by an opaque LLM prompt.",
      meta: "Isolated containers · Hidden test suites · Fair rubric",
      mainPath: "M20 5 L33 12 V28 L20 35 L7 28 V12 Z",
      accentPath: "M7 12 L20 19 L33 12 M20 19 V35",
    },
  ],
  recruiters: [
    {
      num: "01",
      span: "span7",
      title: "Author coding, MCQ, and multi-file projects",
      desc: "Build assessments by hand or draft from a job brief, configure up to five languages, and preview the exact candidate experience before publishing.",
      meta: "13 languages · Candidate-safe preview · Draft validation",
      mainPath: "M8 32 L10 26 L26 10 L30 14 L14 30 Z",
      accentPath: "M22 14 L26 18",
    },
    {
      num: "02",
      span: "span5",
      title: "Single-use email invitations",
      desc: "Send revocable, one-time invitation links per candidate. Published assessment versions stay immutable so every applicant is measured fairly.",
      meta: "Single-use tokens · Resend or revoke · Immutable versions",
      mainPath: "M6 10 H34 V30 H6 Z",
      accentPath: "M6 10 L20 21 L34 10",
    },
    {
      num: "03",
      span: "span5",
      title: "Side-by-side results & leaderboards",
      desc: "Compare candidates across the same published version with test breakdowns, runtime metrics, and audited score overrides.",
      meta: "Version-scoped leaderboard · Full code diff · Audit logs",
      mainPath: "M8 8 H32 V32 H8 Z",
      accentPath: "M13 27 V21 M20 27 V13 M27 27 V17",
    },
    {
      num: "04",
      span: "span7",
      title: "Archived records stay on file",
      desc: "Deleting an assessment safely archives it without erasing invitations, candidate attempts, or compliance audit history.",
      meta: "Non-destructive archive · Full traceability",
      mainPath: "M6 10 H34 V16 H6 Z M8 16 V32 H32 V16",
      accentPath: "M16 23 H24",
    },
  ],
  platform: [
    {
      num: "01",
      span: "span6",
      title: "Isolated execution boundary",
      desc: "All candidate and practice runs execute on a dedicated sandboxed runner service completely separated from the application server.",
      meta: "Sandboxed runtime · Hidden fixtures isolated",
      mainPath: "M20 5 L33 12 V28 L20 35 L7 28 V12 Z",
      accentPath: "M7 12 L20 19 L33 12 M20 19 V35",
    },
    {
      num: "02",
      span: "span6",
      title: "Server-enforced role separation",
      desc: "Candidate, recruiter, and administrator workspaces are isolated on the server with verified organization memberships and audit trails.",
      meta: "Role-based access · Verified email accounts",
      mainPath: "M10 18 H30 V34 H10 Z",
      accentPath: "M14 18 V13 A6 6 0 0 1 26 13 V18",
    },
    {
      num: "03",
      span: "span6",
      title: "Reproducible attempt review",
      desc: "Inspect submitted source code, public and hidden test outcomes, and audited score adjustments in one clear review panel.",
      meta: "Full code review · Test logs · Zero AI grading",
      mainPath: "M8 8 H32 V32 H8 Z",
      accentPath: "M14 15 H26 M14 20 H26 M14 25 H20",
    },
    {
      num: "04",
      span: "span6",
      title: "Built for multi-org hiring teams",
      desc: "Administrators manage organizations and deliberate recruiter access grants so elevated permissions are never assigned automatically.",
      meta: "Explicit grants · Organization scoping",
      mainPath: "M8 34 V8 H24 V34 M24 16 H32 V34 M4 34 H36",
      accentPath: "M13 14 H19 M13 20 H19 M13 26 H19",
    },
  ],
};

function CapabilityCard({ item, idx, reduce }: { item: Item; idx: number; reduce: boolean | null }) {
  return (
    <motion.article
      className={`${styles.card} ${styles[item.span]}`}
      initial={reduce ? false : { opacity: 0, y: 22 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -50px 0px" }}
      transition={{ duration: 0.55, delay: (idx % 2) * 0.08, ease: EASE }}
    >
      <div>
        <div className={styles.cardTop}>
          <span className={styles.cardNum}>{item.num}</span>
          <span className={styles.iconBox} aria-hidden="true">
            <svg
              viewBox="0 0 40 40"
              width="32"
              height="32"
              fill="none"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <motion.path
                d={item.mainPath}
                stroke="currentColor"
                initial={reduce ? false : { pathLength: 0 }}
                whileInView={{ pathLength: 1 }}
                viewport={{ once: true }}
                transition={{ duration: 0.75, delay: 0.1 + idx * 0.06, ease: EASE }}
              />
              <motion.path
                d={item.accentPath}
                stroke="var(--v3-accent)"
                initial={reduce ? false : { pathLength: 0 }}
                whileInView={{ pathLength: 1 }}
                viewport={{ once: true }}
                transition={{ duration: 0.65, delay: 0.35 + idx * 0.06, ease: EASE }}
              />
            </svg>
          </span>
        </div>

        <h3 className={styles.cardTitle}>{item.title}</h3>
        <p className={styles.cardDesc}>{item.desc}</p>
      </div>

      <div className={styles.cardMeta}>{item.meta}</div>
    </motion.article>
  );
}

export default function CapabilitiesBento() {
  const reduce = useReducedMotion();
  const [tab, setTab] = useState<TabId>("candidates");

  return (
    <section className={styles.section} id="capabilities">
      <div className={styles.inner}>
        <div className={styles.head}>
          <p className={styles.kicker}>Capabilities</p>
          <h2 className={styles.title}>Built for both sides of a technical hire.</h2>
          <p className={styles.sub}>
            A calm editor for developers preparing and proving their skills, paired with structured
            verification for hiring teams.
          </p>

          <div className={styles.tabs} role="tablist" aria-label="Platform capabilities">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                data-active={tab === t.id}
                className={styles.tabBtn}
                onClick={() => setTab(t.id)}
              >
                {tab === t.id && (
                  <motion.span
                    layoutId="cap-tab-pill"
                    className={styles.tabPill}
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                  />
                )}
                <span className={styles.tabText}>{t.label}</span>
              </button>
            ))}
          </div>
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={tab}
            className={styles.grid}
            role="tabpanel"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.22, ease: EASE }}
          >
            {DATA[tab].map((item, idx) => (
              <CapabilityCard key={item.title} item={item} idx={idx} reduce={reduce} />
            ))}
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
}
