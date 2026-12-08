"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AnimatePresence,
  easeInOut,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  type MotionValue,
} from "framer-motion";
import styles from "./journey-showcase.module.css";

const EASE = [0.22, 1, 0.36, 1] as const;

const STEPS = [
  {
    num: "01",
    tag: "practice / lru_cache.py",
    badge: "Practice IDE",
    title: "Daily practice in the browser sandbox",
    text: "Ananya starts on CodeBench long before interview week. She opens the free Practice IDE, solves data-structure challenges in Python, runs her own edge cases, and keeps her drafts saved.",
  },
  {
    num: "02",
    tag: "invite / backend-systems-v2",
    badge: "Timed Assessment",
    title: "Invited to a live company assessment",
    text: "A hiring team sends a single-use invitation link. She accepts with one click and steps into a calm, multi-file workspace that already feels like home.",
  },
  {
    num: "03",
    tag: "grading / isolated-runner",
    badge: "Verified Signal",
    title: "Evaluated strictly on working code",
    text: "CodeBench runs her submission in an isolated runner against public and hidden test suites, placing her at the top of the team's leaderboard without résumé bias.",
  },
  {
    num: "04",
    tag: "offer / kestrel-software",
    badge: "Hired",
    title: "Offer signed with an engineering team",
    text: "Because hiring engineers already reviewed clean, passing code, Ananya skips redundant trivia rounds and signs her Senior Software Engineer offer.",
  },
];

const PRACTICE_CODE = [
  "def subarray_sum(nums, k):",
  "    seen = {0: 1}",
  "    total = count = 0",
  "    for n in nums:",
  "        total += n",
  "        count += seen.get(total - k, 0)",
  "        seen[total] = seen.get(total, 0) + 1",
  "    return count",
].join("\n");

type P = { p: MotionValue<number> };

function ScrubReveal({
  p,
  a,
  b = a + 0.18,
  y = 14,
  className,
  children,
}: P & { a: number; b?: number; y?: number; className?: string; children: ReactNode }) {
  const opacity = useTransform(p, [a, b], [0, 1], { ease: easeInOut });
  const ty = useTransform(p, [a, b], [y, 0], { ease: easeInOut });
  return (
    <motion.div className={className} style={{ opacity, y: ty }}>
      {children}
    </motion.div>
  );
}

function ScrubTyped({ p, a, b, text }: P & { a: number; b: number; text: string }) {
  const ref = useRef<HTMLPreElement>(null);

  const paint = (v: number) => {
    const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
    if (ref.current) {
      ref.current.textContent = text.slice(0, Math.round(t * text.length));
    }
  };

  useEffect(() => paint(p.get()), []); // eslint-disable-line react-hooks/exhaustive-deps
  useMotionValueEvent(p, "change", paint);

  return <pre ref={ref} className={styles.codeBox} />;
}

function ScrubBar({
  p,
  a,
  b,
  label,
  value,
}: P & { a: number; b: number; label: string; value: string }) {
  const scaleX = useTransform(p, [a, b], [0, 1], { ease: easeInOut });
  return (
    <div>
      <div className={styles.barHeader}>
        <span>{label}</span>
        <span className={`${styles.mono} ${styles.ok}`}>{value}</span>
      </div>
      <div className={styles.barTrack}>
        <motion.div className={styles.barFill} style={{ scaleX }} />
      </div>
    </div>
  );
}

function StageContent({ step, p }: P & { step: number }) {
  const acceptScale = useTransform(p, [0.22, 0.3, 0.38], [1, 0.94, 1]);
  const sigDraw = useTransform(p, [0.32, 0.82], [0, 1], { ease: easeInOut });
  const sealScale = useTransform(p, [0.68, 0.9], [0.75, 1], { ease: easeInOut });
  const sealOpacity = useTransform(p, [0.68, 0.85], [0, 1], { ease: easeInOut });

  if (step === 0) {
    return (
      <div className={styles.sceneBody}>
        <ScrubTyped p={p} a={0.04} b={0.55} text={PRACTICE_CODE} />
        <div className={styles.rowList}>
          <ScrubReveal p={p} a={0.52} className={styles.rowItem}>
            <span>Sample cases · Custom stdin</span>
            <span className={`${styles.mono} ${styles.ok}`}>3 / 3 passed · 12 ms</span>
          </ScrubReveal>
          <ScrubReveal p={p} a={0.68} className={`${styles.rowItem} ${styles.rowHighlight}`}>
            <span>Python &amp; JS drafts synced</span>
            <span className={`${styles.mono} ${styles.ok}`}>Auto-saved</span>
          </ScrubReveal>
        </div>
      </div>
    );
  }

  if (step === 1) {
    return (
      <div className={styles.sceneBody}>
        <ScrubReveal p={p} a={0.03} className={styles.inviteCard}>
          <span className={`${styles.mono} ${styles.ok}`}>Single-use invitation · Kestrel Software</span>
          <div className={styles.inviteTitle}>Senior Backend Assessment · v2</div>
          <span className={styles.dim}>Multi-file TypeScript project · 45 minutes · Isolated runner</span>
          <motion.span className={styles.acceptPill} style={{ scale: acceptScale }}>
            Accept &amp; enter workspace
          </motion.span>
        </ScrubReveal>

        <div className={styles.rowList}>
          <ScrubReveal p={p} a={0.42} className={styles.rowItem}>
            <span className={styles.mono}>src/rate-limiter.ts · api.ts · spec.ts</span>
            <span className={`${styles.mono} ${styles.dim}`}>41:18 left</span>
          </ScrubReveal>
          <ScrubReveal p={p} a={0.62} className={`${styles.rowItem} ${styles.rowHighlight}`}>
            <span>Public test suite verified</span>
            <span className={`${styles.mono} ${styles.ok}`}>4 / 4 passed · Submitted</span>
          </ScrubReveal>
        </div>
      </div>
    );
  }

  if (step === 2) {
    return (
      <div className={styles.sceneBody}>
        <div className={styles.barGroup}>
          <ScrubBar p={p} a={0.05} b={0.28} label="Public test suite" value="4 / 4 passed" />
          <ScrubBar p={p} a={0.18} b={0.44} label="Hidden edge-case suite" value="12 / 12 passed" />
          <ScrubBar p={p} a={0.32} b={0.56} label="Boundary & regression suite" value="4 / 4 passed" />
        </div>

        <div className={styles.rowList}>
          <ScrubReveal p={p} a={0.55} className={`${styles.rowItem} ${styles.rowHighlight}`}>
            <span>#1 · Ananya Rao (Backend Systems v2)</span>
            <span className={`${styles.mono} ${styles.ok}`}>100 / 100 · Shortlisted</span>
          </ScrubReveal>
          <ScrubReveal p={p} a={0.7} className={styles.rowItem}>
            <span className={styles.dim}>#2 · Rohan Mehta</span>
            <span className={`${styles.mono} ${styles.dim}`}>86 / 100</span>
          </ScrubReveal>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.sceneBody}>
      <ScrubReveal p={p} a={0.04} className={styles.offerSheet}>
        <div className={styles.offerTop}>
          <div>
            <div className={styles.offerOrg}>Kestrel Software</div>
            <div className={styles.offerSub}>Engineering Hiring Committee · Bengaluru</div>
          </div>
          <motion.span
            className={styles.offerSeal}
            style={{ scale: sealScale, opacity: sealOpacity }}
          >
            OFFER ACCEPTED
          </motion.span>
        </div>

        <div>
          <div className={styles.offerRole}>Senior Software Engineer</div>
          <p className={styles.offerCopy}>
            Following your verified CodeBench submission and final architecture review, we are
            pleased to welcome you to the Core Infrastructure team.
          </p>
        </div>

        <div className={styles.sigRow}>
          <svg className={styles.sigSvg} viewBox="0 0 180 54" fill="none" aria-hidden="true">
            <motion.path
              d="M10 38 C 22 10, 32 10, 36 35 C 40 20, 52 18, 56 34 C 66 24, 78 22, 86 35 C 94 25, 108 16, 118 33 C 128 36, 146 29, 168 31"
              stroke="#0d6b4b"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ pathLength: sigDraw }}
            />
          </svg>
          <div className={styles.sigMeta}>
            <div>Ananya Rao</div>
            <div>Practice IDE → Day 1</div>
          </div>
        </div>
      </ScrubReveal>
    </div>
  );
}

export default function JourneyShowcase() {
  const reduce = useReducedMotion();
  const sectionRef = useRef<HTMLElement>(null);
  const [active, setActive] = useState(0);

  const { scrollYProgress: raw } = useScroll({
    target: sectionRef,
    offset: ["start start", "end end"],
  });
  const scrollYProgress = useSpring(raw, {
    stiffness: 75,
    damping: 22,
    mass: 0.55,
    restDelta: 0.0005,
  });

  const localP = useTransform(scrollYProgress, (v) => {
    const scaled = Math.min(0.9999, Math.max(0, v)) * STEPS.length;
    return scaled - Math.floor(scaled);
  });
  const fullP = useMotionValue(1);
  const activeP = reduce ? fullP : localP;

  useMotionValueEvent(scrollYProgress, "change", (v) => {
    const idx = Math.max(0, Math.min(STEPS.length - 1, Math.floor(v * STEPS.length)));
    setActive(idx);
  });

  function scrollToStep(idx: number) {
    const el = sectionRef.current;
    if (!el) return;
    const range = el.offsetHeight - window.innerHeight;
    const target = el.offsetTop + (range * (idx + 0.72)) / STEPS.length;
    window.scrollTo({ top: target, behavior: reduce ? "auto" : "smooth" });
  }

  return (
    <section className={styles.section} id="journey" ref={sectionRef}>
      {/* Desktop Scroll-Scrubbed Pinned Cinema */}
      <div className={styles.sticky}>
        <div className={styles.left}>
          <p className={styles.eyebrow}>The candidate journey</p>
          <h2 className={styles.title}>From first practice line to signed offer letter.</h2>

          <ol className={styles.steps}>
            <span className={styles.rail} aria-hidden="true">
              <motion.span className={styles.railFill} style={{ scaleY: scrollYProgress }} />
            </span>

            {STEPS.map((s, i) => (
              <li key={s.num} className={styles.stepItem} data-active={i === active}>
                <button type="button" className={styles.stepBtn} onClick={() => scrollToStep(i)}>
                  <span className={styles.stepNum}>{s.num}</span>
                  <span className={styles.stepHeading}>{s.title}</span>
                </button>
                <div className={styles.stepDescWrap}>
                  <div className={styles.stepDescInner}>
                    <p className={styles.stepDesc}>{s.text}</p>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <div className={styles.stageCol}>
          <div className={styles.stageFrame}>
            <div className={styles.chromeBar}>
              <span>{STEPS[active].tag}</span>
              <span className={styles.chromeTag}>{STEPS[active].badge}</span>
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={active}
                style={{ flex: 1, display: "flex", flexDirection: "column" }}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.24, ease: EASE }}
              >
                <StageContent step={active} p={activeP} />
              </motion.div>
            </AnimatePresence>
          </div>

          <div className={styles.sceneCaption}>
            <span>Scroll to scrub through each stage</span>
            <span className={styles.mono}>Stage 0{active + 1} / 04</span>
          </div>
        </div>
      </div>

      {/* Tablet / Mobile Stacked Journey */}
      <div className={styles.mobileStack}>
        <div>
          <p className={styles.eyebrow}>The candidate journey</p>
          <h2 className={styles.title}>From first practice line to signed offer letter.</h2>
        </div>

        {STEPS.map((s, idx) => (
          <div key={s.num} className={styles.mobileCard}>
            <div>
              <span className={styles.stepNum}>Stage {s.num}</span>
              <h3 className={styles.stepHeading} style={{ marginTop: 6 }}>
                {s.title}
              </h3>
              <p className={styles.stepDesc} style={{ marginLeft: 0 }}>
                {s.text}
              </p>
            </div>
            <div className={styles.stageFrame}>
              <div className={styles.chromeBar}>
                <span>{s.tag}</span>
                <span className={styles.chromeTag}>{s.badge}</span>
              </div>
              <StageContent step={idx} p={fullP} />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
