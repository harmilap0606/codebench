"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AnimatePresence, motion, useMotionValue, useMotionValueEvent, useReducedMotion,
  useScroll, useSpring, useTransform, easeInOut, type MotionValue,
} from "framer-motion";
import styles from "./how-it-works.module.css";

const EASE = [0.22, 1, 0.36, 1] as const;

const STEPS = [
  { title: "Create an assessment", text: "Add coding and multiple-choice questions, set the details, and check everything in a candidate-safe preview." },
  { title: "Invite candidates", text: "Send single-use invitation links by email. Candidates accept and see their assigned assessment." },
  { title: "Candidates solve", text: "A timed attempt with a built-in code editor. Answers save as they go, and sample cases can be run before submitting." },
  { title: "Review the results", text: "Open graded results, compare candidates on a leaderboard for the same published version, and make the call yourself." },
];

const CODE = "def two_sum(nums, target):\n    seen = {}\n    for i, n in enumerate(nums):\n        if target - n in seen:\n            return [seen[target - n], i]";

type P = { p: MotionValue<number> };

/* Everything below is driven by `p`: the scroll progress (0 to 1) inside the current step.
   Scroll down and things build up; scroll back and they un-build. No timers. */

function Reveal({ p, a, b = a + 0.2, x = 14, className, children }: P & { a: number; b?: number; x?: number; className?: string; children: ReactNode }) {
  const opacity = useTransform(p, [a, b], [0, 1], { ease: easeInOut });
  const tx = useTransform(p, [a, b], [x, 0], { ease: easeInOut });
  return <motion.div className={className} style={{ opacity, x: tx }}>{children}</motion.div>;
}

function Row({ p, a, children }: P & { a: number; children: ReactNode }) {
  return <Reveal p={p} a={a} className={styles.row}>{children}</Reveal>;
}

function Typed({ p, a, b, text }: P & { a: number; b: number; text: string }) {
  const ref = useRef<HTMLPreElement>(null);
  const paint = (v: number) => {
    const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
    if (ref.current) ref.current.textContent = text.slice(0, Math.round(t * text.length));
  };
  useEffect(() => paint(p.get()), []); // eslint-disable-line react-hooks/exhaustive-deps
  useMotionValueEvent(p, "change", paint);
  return <pre ref={ref} className={styles.mini} />;
}

function Recruiter({ step, p }: P & { step: number }) {
  if (step === 0) return (
    <>
      <p className={styles.label}>Assessment title</p>
      <Row p={p} a={0.04}><b>Backend Engineer, Round 1</b></Row>
      <p className={styles.label}>Questions</p>
      <Row p={p} a={0.2}><span className={styles.chip}>Coding</span> Two Sum</Row>
      <Row p={p} a={0.35}><span className={styles.chip}>Multiple choice</span> Time complexity</Row>
      <Row p={p} a={0.5}><span className={styles.chip}>Preview</span> Candidate-safe view</Row>
    </>
  );
  if (step === 1) return (
    <>
      <p className={styles.label}>Invitations</p>
      <Row p={p} a={0.04}><span className={styles.email}>ana@example.com</span><span className={styles.status} data-ok="true">Sent</span></Row>
      <Row p={p} a={0.2}><span className={styles.email}>ravi@example.com</span><span className={styles.status} data-ok="true">Sent</span></Row>
      <Row p={p} a={0.36}><span className={styles.email}>mei@example.com</span><span className={styles.status}>Queued</span></Row>
      <Reveal p={p} a={0.55}><p className={styles.hint}>Each link works once.</p></Reveal>
    </>
  );
  if (step === 2) return (
    <>
      <p className={styles.label}>Attempts</p>
      <Row p={p} a={0.04}><span className={styles.email}>ana@example.com</span><span className={styles.status} data-ok="true"><i className={styles.dot} />In progress</span></Row>
      <Row p={p} a={0.2}><span className={styles.email}>ravi@example.com</span><span className={styles.status}>Not started</span></Row>
      <Row p={p} a={0.36}><span className={styles.email}>mei@example.com</span><span className={styles.status}>Not started</span></Row>
    </>
  );
  return (
    <>
      <p className={styles.label}>Results</p>
      <Row p={p} a={0.04}><span className={styles.email}>ana@example.com</span><span className={styles.status} data-ok="true">Submitted</span></Row>
      <Row p={p} a={0.2}><span className={styles.email}>ravi@example.com</span><span className={styles.status} data-ok="true">Submitted</span></Row>
      <Row p={p} a={0.36}><span className={styles.email}>mei@example.com</span><span className={styles.status}>Not started</span></Row>
      <Reveal p={p} a={0.55}><p className={styles.hint}>Open any attempt to review it.</p></Reveal>
    </>
  );
}

function Accept({ p }: P) {
  const scale = useTransform(p, [0.7, 0.8, 0.9], [1, 0.93, 1]); // "click" as you scroll
  return <motion.span className={styles.accept} style={{ scale }}>Accept invitation</motion.span>;
}

function Done({ p }: P) {
  const pop = useTransform(p, [0, 0.25], [0.6, 1]);
  const fade = useTransform(p, [0, 0.2], [0, 1]);
  const draw = useTransform(p, [0.2, 0.6], [0, 1]);
  return (
    <div className={styles.done}>
      <motion.svg width="64" height="64" viewBox="0 0 64 64" fill="none" aria-hidden="true" style={{ scale: pop, opacity: fade }}>
        <circle cx="32" cy="32" r="28" fill="var(--green)" />
        <motion.path d="M19 33l9 9 17-19" stroke="var(--on-green)" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" style={{ pathLength: draw }} />
      </motion.svg>
      <Reveal p={p} a={0.4} x={8}><b>Submitted</b></Reveal>
      <Reveal p={p} a={0.55} x={8}><span className={styles.hint}>Your attempt was submitted.</span></Reveal>
    </div>
  );
}

function Candidate({ step, p }: P & { step: number }) {
  if (step === 0) return (
    <div className={styles.empty}><span className={styles.emptyIcon} /><p>No assessments yet</p></div>
  );
  if (step === 1) return (
    <Reveal p={p} a={0.2} b={0.4} className={styles.invite}>
      <p className={styles.label}>Invitation</p>
      <b>Backend Engineer, Round 1</b>
      <span className={styles.hint}>You have been invited to complete this assessment.</span>
      <Accept p={p} />
    </Reveal>
  );
  if (step === 2) return (
    <>
      <Reveal p={p} a={0.02} className={styles.timerRow}><span className={styles.chip}>Timed</span><span className={styles.chip}>Python</span></Reveal>
      <Typed p={p} a={0.1} b={0.6} text={CODE} />
      <Row p={p} a={0.6}>Run sample cases <span className={styles.status} data-ok="true">Ready</span></Row>
      <Row p={p} a={0.72}>Answer saved <span className={styles.status} data-ok="true">Auto-save</span></Row>
    </>
  );
  return <Done p={p} />;
}

/** Window with a title bar; content cross-fades quickly when the step changes. */
function Win({ title, tag, step, children }: { title: string; tag: string; step: number; children: ReactNode }) {
  return (
    <div className={styles.win}>
      <span className={styles.tag}>{tag}</span>
      <div className={styles.bar}><span className={styles.dots}><i /><i /><i /></span>{title}</div>
      <div className={styles.content}>
        <AnimatePresence mode="wait">
          <motion.div key={step} className={styles.inner}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.26, ease: EASE }}>
            {children}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

/**
 * Pinned, scroll-scrubbed story. The section stays on screen while you scroll through 4 steps.
 * Within each step the windows build up in direct response to scroll position (and reverse when you scroll back).
 */
export default function HowItWorks() {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const { scrollYProgress: raw } = useScroll({ target: ref, offset: ["start start", "end end"] });
  // Spring-smooth the raw scroll so wheel ticks glide instead of jumping (overdamped: no overshoot).
  const scrollYProgress = useSpring(raw, { stiffness: 70, damping: 22, mass: 0.6, restDelta: 0.0005 });

  const local = useTransform(scrollYProgress, (v) => {
    const x = Math.min(0.9999, Math.max(0, v)) * STEPS.length;
    return x - Math.floor(x);
  });
  const done = useMotionValue(1);
  const p = reduce ? done : local; // reduced motion: show every step fully built

  useMotionValueEvent(scrollYProgress, "change", (v) => {
    setActive(Math.max(0, Math.min(STEPS.length - 1, Math.floor(v * STEPS.length))));
  });

  return (
    <section className={styles.section} id="how" ref={ref}>
      <div className={styles.sticky}>
        <div className={styles.left}>
          <p className={styles.eyebrow}>How it works</p>
          <h2 className={styles.title}>From first question to final result</h2>

          <ol className={styles.steps}>
            <span className={styles.rail} aria-hidden="true">
              <motion.span className={styles.railFill} style={{ scaleY: scrollYProgress }} />
            </span>
            {STEPS.map((s, i) => (
              <li key={s.title} className={styles.step} data-active={i === active}>
                <button type="button" className={styles.stepBtn} onClick={() => {
                  const el = ref.current; if (!el) return;
                  const range = el.offsetHeight - window.innerHeight;
                  window.scrollTo({ top: el.offsetTop + (range * (i + 0.8)) / STEPS.length, behavior: reduce ? "auto" : "smooth" });
                }}>
                  <span className={styles.num}>0{i + 1}</span>
                  <span className={styles.stepTitle}>{s.title}</span>
                </button>
                <div className={styles.stepText}><p>{s.text}</p></div>
              </li>
            ))}
          </ol>
        </div>

        <div className={styles.scene} aria-hidden="true">
          <Win title="Recruiter portal" tag="recruiter" step={active}><Recruiter step={active} p={p} /></Win>
          <Win title="Candidate" tag="candidate" step={active}><Candidate step={active} p={p} /></Win>
          <p className={styles.note}>Illustration only. Names and data are examples.</p>
        </div>
      </div>
    </section>
  );
}
