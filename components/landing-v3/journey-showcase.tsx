"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { VsCodeCodeBlock, type VsCodeLanguage } from "@/components/theme-preview/vscode-editor";
import styles from "./journey-showcase.module.css";

const STEP_DURATION_MS = 5500;

const STEPS: Array<{
  num: string;
  tag: string;
  badge: string;
  lang: VsCodeLanguage | "terminal";
  title: string;
  text: string;
  code: string;
  rows: Array<{ label: string; value: string; pass: boolean }>;
}> = [
  {
    num: "01",
    tag: "practice / lru_cache.py",
    badge: "Practice IDE",
    lang: "python",
    title: "Daily practice in the browser sandbox",
    text: "Start in the free Practice IDE long before interview week. Solve data-structure challenges in Python or JavaScript, test custom stdin edge cases, and keep drafts saved automatically.",
    code: [
      "def subarray_sum(nums, k):",
      "    seen = {0: 1}",
      "    total = count = 0",
      "    for n in nums:",
      "        total += n",
      "        count += seen.get(total - k, 0)",
      "        seen[total] = seen.get(total, 0) + 1",
      "    return count",
    ].join("\n"),
    rows: [
      { label: "Sample cases — Custom stdin", value: "3 / 3 PASS (12 ms)", pass: true },
      { label: "Python & JS drafts synced", value: "AUTO-SAVED", pass: true },
    ],
  },
  {
    num: "02",
    tag: "invite / backend-systems-v2",
    badge: "Timed Assessment",
    lang: "terminal",
    title: "Invited to a live company assessment",
    text: "Accept a single-use invitation link with one click and step into a multi-file timed workspace that behaves identically to the practice environment.",
    code: [
      "INVITATION :: KESTREL SOFTWARE",
      "ASSESSMENT :: Senior Backend Systems v2",
      "FORMAT     :: Multi-file TypeScript project",
      "WINDOW     :: 45 minutes / Isolated runner",
      "FILES      :: src/rate-limiter.ts, api.ts, spec.ts",
    ].join("\n"),
    rows: [
      { label: "Workspace files mounted", value: "3 FILES READY", pass: false },
      { label: "Public test suite verified", value: "4 / 4 PASS", pass: true },
    ],
  },
  {
    num: "03",
    tag: "grading / isolated-runner",
    badge: "Verified Signal",
    lang: "terminal",
    title: "Evaluated strictly on working code",
    text: "Submissions execute inside an isolated runner against public and hidden test suites, ranking every candidate on deterministic pass counts instead of résumé buzzwords.",
    code: [
      "PUBLIC SUITE     [██████████]  4 / 4  PASS",
      "HIDDEN EDGE CASE [██████████] 12 / 12 PASS",
      "REGRESSION SUITE [██████████]  4 / 4  PASS",
      "------------------------------------------",
      "TOTAL SCORE      100 / 100   (RANK #1)",
    ].join("\n"),
    rows: [
      { label: "#1 — Ananya Rao (Backend Systems v2)", value: "100 / 100", pass: true },
      { label: "#2 — Rohan Mehta", value: "86 / 100", pass: false },
    ],
  },
  {
    num: "04",
    tag: "offer / kestrel-software",
    badge: "Hiring Decision",
    lang: "terminal",
    title: "Offer signed with an engineering team",
    text: "Because hiring engineers already inspected reproducible passing code and diffs, candidates skip redundant trivia rounds and move straight to an engineering offer.",
    code: [
      "ORG        :: Kestrel Software — Core Infrastructure",
      "ROLE       :: Senior Software Engineer",
      "VERDICT    :: STRONG HIRE (20 / 20 TESTS PASSED)",
      "REVIEW     :: Reproducible diff + deterministic score",
      "STATUS     :: OFFER ACCEPTED",
    ].join("\n"),
    rows: [
      { label: "Candidate", value: "ANANYA RAO", pass: false },
      { label: "Pipeline", value: "PRACTICE IDE -> DAY 1", pass: true },
    ],
  },
];

export default function JourneyShowcase() {
  const reduce = useReducedMotion();
  const [active, setActive] = useState(0);
  const [autoPlay, setAutoPlay] = useState(true);
  const [hovered, setHovered] = useState(false);

  const isAdvancing = autoPlay && !hovered && !reduce;

  useEffect(() => {
    if (!isAdvancing) return;
    const id = window.setInterval(() => {
      setActive((prev) => (prev + 1) % STEPS.length);
    }, STEP_DURATION_MS);
    return () => window.clearInterval(id);
  }, [isAdvancing]);

  const current = STEPS[active];

  return (
    <section
      className={styles.section}
      id="journey"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div className={styles.inner}>
        <div className={styles.headerRow}>
          <div className={styles.header}>
            <p className={styles.kicker}>WORKFLOW</p>
            <h2 className={styles.title}>FROM FIRST LINE TO SIGNED OFFER</h2>
            <p className={styles.sub}>
              Four deterministic stages connecting daily developer practice to transparent technical hiring.
            </p>
          </div>

          <button
            type="button"
            className={styles.playBtn}
            aria-pressed={autoPlay}
            onClick={() => setAutoPlay((prev) => !prev)}
          >
            <span className={`${styles.playDot} ${isAdvancing ? styles.playDotLive : ""}`} aria-hidden="true" />
            <span>{autoPlay ? "Auto-play: ON" : "Auto-play: PAUSED"}</span>
          </button>
        </div>

        <div className={styles.grid}>
          <ol className={styles.stepList}>
            {STEPS.map((step, idx) => {
              const isActive = idx === active;
              return (
                <li key={step.num} className={`${styles.stepItem} ${isActive ? styles.stepItemActive : ""}`}>
                  <button
                    type="button"
                    className={styles.stepBtn}
                    aria-pressed={isActive}
                    onClick={() => setActive(idx)}
                  >
                    <span className={styles.stepNum}>{step.num}</span>
                    <span className={styles.stepCopy}>
                      <span className={styles.stepHeading}>{step.title}</span>
                      <span className={styles.stepDesc}>{step.text}</span>
                    </span>
                  </button>
                  {isActive && (
                    <span
                      key={`${step.num}-${isAdvancing ? "run" : "hold"}`}
                      className={`${styles.stepProgress} ${isAdvancing ? styles.stepProgressAnimated : styles.stepProgressStatic}`}
                      aria-hidden="true"
                    />
                  )}
                </li>
              );
            })}
          </ol>

          <div className={styles.stagePanel}>
            <div className={styles.stageBar}>
              <span>{current.tag}</span>
              <span className={styles.stageBadgeWrap}>
                <span className={styles.liveDot} aria-hidden="true" />
                <span className={styles.stageBadge}>{current.badge}</span>
              </span>
            </div>

            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={current.num}
                className={styles.stageBody}
                initial={{ opacity: 0.25, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0.25, y: -6 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              >
                <VsCodeCodeBlock
                  code={current.code}
                  language={current.lang}
                  showLineNumbers={current.lang !== "terminal"}
                />

                <div className={styles.rowList}>
                  {current.rows.map((row) => (
                    <div key={row.label} className={styles.rowItem}>
                      <span>{row.label}</span>
                      <span className={row.pass ? styles.passVal : styles.mutedVal}>
                        {row.value}
                      </span>
                    </div>
                  ))}
                </div>
              </motion.div>
            </AnimatePresence>

            <div className={styles.stageFooter}>
              <span>Stage {current.num} / 04</span>
              <span>Deterministic execution pipeline</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
