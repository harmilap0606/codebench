"use client";

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { motion, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform } from "framer-motion";
import styles from "./hero.module.css";

const EASE = [0.22, 1, 0.36, 1] as const;
const HEAD_WORDS = ["Practice", "with", "precision.", "Get", "hired", "on"];

type TabKey = "practice" | "assessment" | "offer";

type WorkspaceTab = {
  key: TabKey;
  label: string;
  file: string;
  runtime: string;
  kicker: string;
  title: string;
  desc: string;
  code: string;
  cases: Array<{ name: string; detail: string; status: string }>;
  consoleLeft: string;
  consoleRight: string;
};

const TABS: WorkspaceTab[] = [
  {
    key: "practice",
    label: "Practice IDE",
    file: "lru_cache.py",
    runtime: "Python 3.12 · Isolated runner",
    kicker: "Step 01 · Practice workspace",
    title: "Sharpen problem solving before the interview clock starts.",
    desc: "Write clean solutions with custom stdin, measure latency on edge cases, and keep drafts saved between visits.",
    code: [
      "from collections import OrderedDict",
      "",
      "class LRUCache:",
      "    def __init__(self, cap: int):",
      "        self.cap = cap",
      "        self.store = OrderedDict()",
      "",
      "    def get(self, key: int) -> int:",
      "        if key not in self.store:",
      "            return -1",
      "        self.store.move_to_end(key)",
      "        return self.store[key]",
    ].join("\n"),
    cases: [
      { name: "Case 1 · Eviction order", detail: "11 ms", status: "Passed" },
      { name: "Case 2 · Duplicate put", detail: "13 ms", status: "Passed" },
      { name: "Case 3 · Capacity 10k", detail: "19 ms", status: "Passed" },
    ],
    consoleLeft: "3 / 3 sample checks passed",
    consoleRight: "Auto-saved · 0 warnings",
  },
  {
    key: "assessment",
    label: "Timed Assessment",
    file: "src/rate-limiter.ts",
    runtime: "TypeScript · Node 22 Sandbox",
    kicker: "Step 02 · Live company exam",
    title: "Solve real multi-file tasks under calm, transparent rules.",
    desc: "Accept a single-use invite, write production TypeScript across files, and run public specs before submitting.",
    code: [
      "export function allowRequest(bucket: Bucket, now: number) {",
      "  const elapsed = Math.max(0, now - bucket.updatedAt);",
      "  const tokens = Math.min(",
      "    bucket.limit,",
      "    bucket.tokens + elapsed * bucket.rate",
      "  );",
      "  if (tokens < 1) return { ok: false, left: 0 };",
      "  bucket.tokens = tokens - 1;",
      "  bucket.updatedAt = now;",
      "  return { ok: true, left: Math.floor(bucket.tokens) };",
      "}",
    ].join("\n"),
    cases: [
      { name: "Public suite · Burst cap", detail: "4 / 4", status: "Passed" },
      { name: "Hidden suite · Clock skew", detail: "12 / 12", status: "Verified" },
      { name: "Edge cases · Empty bucket", detail: "4 / 4", status: "Clean" },
    ],
    consoleLeft: "20 / 20 test assertions verified",
    consoleRight: "38:14 remaining",
  },
  {
    key: "offer",
    label: "Hiring Decision",
    file: "review/panel-summary.json",
    runtime: "Deterministic test grading",
    kicker: "Step 03 · Engineering review",
    title: "Turn verified working code directly into an offer.",
    desc: "Engineering managers inspect reproducible test runs and readable diffs instead of filtering by résumé buzzwords.",
    code: [
      "{",
      '  "candidate": "Ananya Rao",',
      '  "assessment": "Backend Systems v2",',
      '  "testsPassed": "20 / 20",',
      '  "score": "100 / 100",',
      '  "leaderboardRank": 1,',
      '  "panelDecision": "Strong Hire",',
      '  "role": "Senior Software Engineer"',
      "}",
    ].join("\n"),
    cases: [
      { name: "Deterministic score", detail: "100 / 100", status: "Rank #1" },
      { name: "Code review", detail: "Approved", status: "Fast-track" },
      { name: "Final outcome", detail: "Day 1", status: "Offer Signed" },
    ],
    consoleLeft: "Offer extended · Senior Backend Engineer",
    consoleRight: "Zero AI candidate scoring",
  },
];

function highlightLine(line: string): ReactNode[] {
  return line
    .split(/(\b(?:from|import|class|def|if|not|in|return|export|function|const)\b|\b(?:LRUCache|OrderedDict|allowRequest|Math|Bucket)\b|\b\d+\b|"[^"]*")/)
    .map((part, i) => {
      if (/^(from|import|class|def|if|not|in|return|export|function|const)$/.test(part)) {
        return <span key={i} className={styles.kw}>{part}</span>;
      }
      if (/^(LRUCache|OrderedDict|allowRequest|Math|Bucket)$/.test(part)) {
        return <span key={i} className={styles.fn}>{part}</span>;
      }
      if (/^\d+$/.test(part) || /^".*"$/.test(part)) {
        return <span key={i} className={styles.num}>{part}</span>;
      }
      return part;
    });
}

export default function Hero() {
  const reduce = useReducedMotion();
  const [tabIdx, setTabIdx] = useState(0);
  const [typedLen, setTypedLen] = useState(0);
  const [running, setRunning] = useState(false);
  const [passedCount, setPassedCount] = useState(3);

  const stageRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress: raw } = useScroll({
    target: stageRef,
    offset: ["start end", "end start"],
  });
  const smooth = useSpring(raw, { stiffness: 90, damping: 24, mass: 0.55 });
  const rotateX = useTransform(smooth, [0, 0.34], reduce ? [0, 0] : [14, 0]);
  const scale = useTransform(smooth, [0, 0.34], reduce ? [1, 1] : [0.93, 1]);
  const y = useTransform(smooth, [0, 1], reduce ? [0, 0] : [36, -28]);

  // Tactile magnetic pull on the primary hero CTA button
  const btnX = useMotionValue(0);
  const btnY = useMotionValue(0);
  const springBtnX = useSpring(btnX, { stiffness: 260, damping: 20 });
  const springBtnY = useSpring(btnY, { stiffness: 260, damping: 20 });

  function onMagneticMove(e: MouseEvent<HTMLDivElement>) {
    if (reduce) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const dx = (e.clientX - (rect.left + rect.width / 2)) * 0.22;
    const dy = (e.clientY - (rect.top + rect.height / 2)) * 0.26;
    btnX.set(dx);
    btnY.set(dy);
  }

  function onMagneticLeave() {
    btnX.set(0);
    btnY.set(0);
  }

  const activeTab = TABS[tabIdx];

  useEffect(() => {
    if (reduce) {
      setTypedLen(activeTab.code.length);
      setPassedCount(activeTab.cases.length);
      return;
    }

    setTypedLen(0);
    setPassedCount(0);
    let i = 0;
    let rafTimer = 0;

    const tick = () => {
      i = Math.min(activeTab.code.length, i + 4);
      setTypedLen(i);
      if (i < activeTab.code.length) {
        rafTimer = window.setTimeout(tick, 18);
      } else {
        setPassedCount(activeTab.cases.length);
      }
    };

    rafTimer = window.setTimeout(tick, 160);
    return () => window.clearTimeout(rafTimer);
  }, [activeTab.code, activeTab.cases.length, reduce]);

  function handleRunChecks() {
    if (running) return;
    setRunning(true);
    setPassedCount(0);
    window.setTimeout(() => setPassedCount(1), 220);
    window.setTimeout(() => setPassedCount(2), 460);
    window.setTimeout(() => {
      setPassedCount(activeTab.cases.length);
      setRunning(false);
    }, 700);
  }

  const shownLines = activeTab.code.slice(0, typedLen).split("\n");

  return (
    <section className={styles.hero} id="top">
      <div className={styles.copy}>
        <motion.p
          className={styles.kicker}
          initial={reduce ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: EASE }}
        >
          Practice IDE · Timed Assessments · Technical Hiring
        </motion.p>

        <h1 className={styles.title}>
          {HEAD_WORDS.map((word, idx) => (
            <span className={styles.mask} key={word + idx}>
              <motion.span
                className={styles.word}
                initial={reduce ? false : { y: "110%" }}
                animate={{ y: 0 }}
                transition={{ duration: 0.65, delay: 0.1 + idx * 0.055, ease: EASE }}
              >
                {word}
              </motion.span>
            </span>
          ))}{" "}
          <span className={styles.accentWrap}>
            <span className={styles.mask}>
              <motion.span
                className={styles.word}
                initial={reduce ? false : { y: "110%" }}
                animate={{ y: 0 }}
                transition={{ duration: 0.68, delay: 0.48, ease: EASE }}
              >
                real code.
              </motion.span>
            </span>
            <svg
              className={styles.underlineSvg}
              viewBox="0 0 300 16"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <motion.path
                d="M4 11 C 72 3, 148 14, 296 7"
                fill="none"
                stroke="currentColor"
                strokeWidth="4.5"
                strokeLinecap="round"
                initial={reduce ? false : { pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.8, delay: 0.72, ease: EASE }}
              />
            </svg>
          </span>
        </h1>

        <motion.p
          className={styles.sub}
          initial={reduce ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, delay: 0.45, ease: EASE }}
        >
          One calm workspace where developers sharpen their craft in the browser IDE, prove their
          engineering judgment in timed project assessments, and earn offers at top teams.
        </motion.p>

        <motion.div
          className={styles.actions}
          initial={reduce ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, delay: 0.56, ease: EASE }}
        >
          <motion.div
            style={{ x: springBtnX, y: springBtnY }}
            onMouseMove={onMagneticMove}
            onMouseLeave={onMagneticLeave}
          >
            <Link href="/register" className={styles.primaryBtn}>
              <span>Start practicing free</span>
              <span className={styles.arrow} aria-hidden="true">→</span>
            </Link>
          </motion.div>
          <Link href="/practice" className={styles.secondaryLink}>
            Try the Practice IDE
          </Link>
        </motion.div>

        <div className={styles.metaStrip}>
          <span>13 execution languages</span>
          <span className={styles.sep} aria-hidden="true">·</span>
          <span>Isolated sandbox runners</span>
          <span className={styles.sep} aria-hidden="true">·</span>
          <span>Deterministic test-case grading</span>
        </div>
      </div>

      <div className={styles.stageWrap} ref={stageRef}>
        <motion.div className={styles.window} style={{ y, scale, rotateX }}>
          <div className={styles.windowBar}>
            <div className={styles.modeTabs} role="tablist" aria-label="Interactive workspace preview">
              {TABS.map((tab, idx) => (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={tabIdx === idx}
                  className={`${styles.modeTab} ${tabIdx === idx ? styles.modeTabActive : ""}`}
                  onClick={() => setTabIdx(idx)}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button type="button" className={styles.runBtn} onClick={handleRunChecks}>
              {running ? "Running..." : "▶ Run checks"}
            </button>
          </div>

          <div className={styles.windowBody}>
            <div className={styles.leftPane}>
              <div>
                <span className={styles.paneLabel}>{activeTab.kicker}</span>
                <h2 className={styles.paneTitle}>{activeTab.title}</h2>
                <p className={styles.paneDesc}>{activeTab.desc}</p>
              </div>

              <div className={styles.caseList}>
                {activeTab.cases.map((c, idx) => {
                  const done = idx < passedCount;
                  return (
                    <div key={c.name} className={styles.caseRow}>
                      <span>{c.name}</span>
                      <span className={done ? styles.casePass : styles.caseMuted}>
                        {done ? `${c.status} · ${c.detail}` : "Running..."}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className={styles.rightPane}>
              <div>
                <div className={styles.editorHeader}>
                  <span>{activeTab.file}</span>
                  <span>{activeTab.runtime}</span>
                </div>

                <div className={styles.editorArea}>
                  <div className={styles.gutter} aria-hidden="true">
                    {Array.from({ length: Math.max(11, shownLines.length) }, (_, i) => (
                      <span key={i}>{i + 1}</span>
                    ))}
                  </div>
                  <pre className={styles.codeSrc}>
                    {shownLines.map((line, i) => (
                      <div key={i}>
                        {highlightLine(line)}
                        {i === shownLines.length - 1 && typedLen < activeTab.code.length && (
                          <span className={styles.caret} />
                        )}
                      </div>
                    ))}
                  </pre>
                </div>
              </div>

              <div className={styles.consoleBar}>
                <span className={styles.casePass}>
                  {running ? "Executing test suite in isolated runner..." : activeTab.consoleLeft}
                </span>
                <span className={styles.caseMuted}>{activeTab.consoleRight}</span>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
