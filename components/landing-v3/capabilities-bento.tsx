"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useInView, useReducedMotion } from "framer-motion";
import styles from "./capabilities-bento.module.css";

type TabId = "candidates" | "recruiters" | "platform";

const TABS: Array<{ id: TabId; label: string }> = [
  { id: "candidates", label: "For candidates" },
  { id: "recruiters", label: "For recruiters" },
  { id: "platform", label: "Platform" },
];

type ProofStat = {
  prefix?: string;
  target: number;
  suffix?: string;
  label: string;
};

const PROOF_STATS: ProofStat[] = [
  { target: 13, label: "EXECUTION LANGUAGES" },
  { target: 100, suffix: "%", label: "DETERMINISTIC GRADING" },
  { prefix: "<", target: 50, suffix: "ms", label: "SANDBOX COLD START" },
  { target: 0, label: "AI CANDIDATE SCORING" },
];

type Item = {
  num: string;
  title: string;
  desc: string;
  meta: string[];
};

const DATA: Record<TabId, Item[]> = {
  candidates: [
    {
      num: "01",
      title: "Monaco editor built for real coding flow",
      desc: "Practice in Python and JavaScript with custom stdin, instant runs, and per-language drafts that stay saved every time you return.",
      meta: ["Free Practice IDE", "Persistent drafts", "Zero score impact"],
    },
    {
      num: "02",
      title: "Multi-file project exams with live terminal",
      desc: "Edit services, components, and tests across real directories inside a calm, distraction-free timed workspace.",
      meta: ["Node HTTP", "React", "Python", "Java"],
    },
    {
      num: "03",
      title: "Verify sample tests before submitting",
      desc: "Run public sample suites as you build, watch answers auto-save continuously, and review your attempt outcome once graded.",
      meta: ["Live sample checks", "Auto-save", "Transparent results"],
    },
    {
      num: "04",
      title: "Judged strictly by deterministic tests",
      desc: "Your code is evaluated inside an isolated execution runner against real test suites—never scored by an opaque LLM prompt.",
      meta: ["Isolated containers", "Hidden test suites", "Fair rubric"],
    },
  ],
  recruiters: [
    {
      num: "01",
      title: "Author coding, MCQ, and multi-file projects",
      desc: "Build assessments by hand or draft from a job brief, configure up to five languages, and preview the exact candidate experience before publishing.",
      meta: ["13 languages", "Candidate-safe preview", "Draft validation"],
    },
    {
      num: "02",
      title: "Single-use email invitations",
      desc: "Send revocable, one-time invitation links per candidate. Published assessment versions stay immutable so every applicant is measured fairly.",
      meta: ["Single-use tokens", "Resend or revoke", "Immutable versions"],
    },
    {
      num: "03",
      title: "Side-by-side results & leaderboards",
      desc: "Compare candidates across the same published version with test breakdowns, runtime metrics, and audited score overrides.",
      meta: ["Version-scoped leaderboard", "Full code diff", "Audit logs"],
    },
    {
      num: "04",
      title: "Archived records stay on file",
      desc: "Deleting an assessment safely archives it without erasing invitations, candidate attempts, or compliance audit history.",
      meta: ["Non-destructive archive", "Full traceability"],
    },
  ],
  platform: [
    {
      num: "01",
      title: "Isolated execution boundary",
      desc: "All candidate and practice runs execute on a dedicated sandboxed runner service completely separated from the application server.",
      meta: ["Sandboxed runtime", "Hidden fixtures isolated"],
    },
    {
      num: "02",
      title: "Server-enforced role separation",
      desc: "Candidate, recruiter, and administrator workspaces are isolated on the server with verified organization memberships and audit trails.",
      meta: ["Role-based access", "Verified email accounts"],
    },
    {
      num: "03",
      title: "Reproducible attempt review",
      desc: "Inspect submitted source code, public and hidden test outcomes, and audited score adjustments in one clear review panel.",
      meta: ["Full code review", "Test logs", "Zero AI grading"],
    },
    {
      num: "04",
      title: "Built for multi-org hiring teams",
      desc: "Administrators manage organizations and deliberate recruiter access grants so elevated permissions are never assigned automatically.",
      meta: ["Explicit grants", "Organization scoping"],
    },
  ],
};

function ProofCounter({ stat, active }: { stat: ProofStat; active: boolean }) {
  const reduce = useReducedMotion();
  const [val, setVal] = useState(stat.target);
  const ranRef = useRef(false);

  useEffect(() => {
    if (!active || reduce || ranRef.current || stat.target === 0) return;
    ranRef.current = true;
    const duration = 680;
    const start = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setVal(Math.round(stat.target * eased));
      if (p < 1) {
        raf = window.requestAnimationFrame(tick);
      }
    };

    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [active, reduce, stat.target]);

  return (
    <div className={styles.statCell}>
      <span className={styles.statValue}>
        {stat.prefix ?? ""}
        {val}
        {stat.suffix ?? ""}
      </span>
      <span className={styles.statLabel}>{stat.label}</span>
    </div>
  );
}

export default function CapabilitiesBento() {
  const [tab, setTab] = useState<TabId>("candidates");
  const statsRef = useRef<HTMLDivElement | null>(null);
  const statsInView = useInView(statsRef, { once: true, amount: 0.4 });

  return (
    <section className={styles.section} id="capabilities">
      <div className={styles.inner}>
        <div className={styles.headRow}>
          <div className={styles.headCopy}>
            <p className={styles.kicker}>CAPABILITIES</p>
            <h2 className={styles.title}>BUILT FOR BOTH SIDES OF A TECHNICAL HIRE</h2>
            <p className={styles.sub}>
              A focused editor for developers preparing and proving their skills, paired with structured verification for hiring teams.
            </p>
          </div>

          <div className={styles.tabs} role="tablist" aria-label="Platform capabilities">
            {TABS.map((t) => {
              const isActive = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className={`${styles.tabBtn} ${isActive ? styles.tabBtnActive : ""}`}
                  onClick={() => setTab(t.id)}
                >
                  {isActive && (
                    <motion.span
                      layoutId="cap-tab-fill"
                      className={styles.tabFill}
                      transition={{ type: "spring", stiffness: 520, damping: 38 }}
                    />
                  )}
                  <span className={styles.tabLabel}>{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div ref={statsRef} className={styles.statsBar} aria-label="Platform runtime metrics">
          {PROOF_STATS.map((stat) => (
            <ProofCounter key={stat.label} stat={stat} active={statsInView} />
          ))}
        </div>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={tab}
            className={styles.grid}
            role="tabpanel"
            initial={{ opacity: 0.35, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0.35, y: -6 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          >
            {DATA[tab].map((item) => (
              <article key={item.title} className={styles.card}>
                <span className={styles.cornerTL} aria-hidden="true" />
                <span className={styles.cornerBR} aria-hidden="true" />
                <div>
                  <span className={styles.cardNum}>{item.num}</span>
                  <h3 className={styles.cardTitle}>{item.title}</h3>
                  <p className={styles.cardDesc}>{item.desc}</p>
                </div>

                <div className={styles.cardMeta}>
                  {item.meta.map((entry, idx) => (
                    <span key={entry} className={styles.metaEntry}>
                      {idx > 0 && <span className={styles.pixelSep} aria-hidden="true" />}
                      <span>{entry}</span>
                    </span>
                  ))}
                </div>
              </article>
            ))}
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
}
