"use client";

import { useRef, type ReactNode } from "react";
import Link from "next/link";
import { motion, useReducedMotion, useScroll, useSpring, useTransform } from "framer-motion";
import PillButton from "./pill-button";
import CodeDemo from "./code-demo";
import styles from "./hero.module.css";

const EASE = [0.22, 1, 0.36, 1] as const;
const WORDS = ["Hire", "developers", "who", "can"];

/**
 * Lemonade-style hero: centered words reveal, then an illustrated scene below
 * that rises, scales and un-tilts as you scroll.
 */
export default function Hero() {
  const reduce = useReducedMotion();
  const stageRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress: raw } = useScroll({ target: stageRef, offset: ["start end", "end start"] });
  const scrollYProgress = useSpring(raw, { stiffness: 80, damping: 24, mass: 0.6, restDelta: 0.0005 });
  const y = useTransform(scrollYProgress, [0, 1], reduce ? [0, 0] : [70, -50]);
  const scale = useTransform(scrollYProgress, [0, 0.35], reduce ? [1, 1] : [0.9, 1]);
  const rotateX = useTransform(scrollYProgress, [0, 0.35], reduce ? [0, 0] : [16, 0]);
  // Handwritten notes fade in once the laptop is on screen, and travel with it.
  const noteLeft = useTransform(scrollYProgress, [0.2, 0.34], reduce ? [1, 1] : [0, 1]);
  const noteRight = useTransform(scrollYProgress, [0.25, 0.39], reduce ? [1, 1] : [0, 1]);

  const word = (w: string, i: number, extra?: string, after?: ReactNode) => (
    <span className={styles.mask} key={w + i}>
      <motion.span className={`${styles.word} ${extra ?? ""}`}
        initial={reduce ? false : { y: "110%" }} animate={{ y: 0 }}
        transition={{ duration: 0.7, delay: 0.15 + i * 0.08, ease: EASE }}>
        {w}{after}
      </motion.span>
    </span>
  );

  return (
    <section className={styles.hero} id="top">
      <div className={styles.copy}>
        <motion.p className={styles.eyebrow}
          initial={reduce ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: EASE }}>
          Coding assessments for hiring teams
        </motion.p>

        <h1 className={styles.title}>
          {WORDS.map((w, i) => word(w, i))}
          <span className={styles.accentWrap}>
            {word("actually", 4, styles.accent)}
            {word("code", 5, styles.accent, <span className={styles.period}>.</span>)}
            <svg className={styles.underline} viewBox="0 0 300 14" preserveAspectRatio="none" aria-hidden="true">
              <motion.path d="M3 9 C 60 2, 120 13, 180 6 S 270 4, 297 8" fill="none" stroke="var(--green)" strokeWidth="4" strokeLinecap="round"
                initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: 1 }}
                transition={{ duration: 0.8, delay: 1.0, ease: EASE }} />
            </svg>
          </span>
        </h1>

        <motion.p className={styles.sub}
          initial={reduce ? false : { opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.7, ease: EASE }}>
          Create coding and multiple-choice assessments, invite candidates, and review their results in one workspace.
          Candidates get a built-in editor to practice in.
        </motion.p>

        <motion.div className={styles.actions}
          initial={reduce ? false : { opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.85, ease: EASE }}>
          <PillButton href="/register" variant="dark">Get started</PillButton>
          <Link href="/practice" className={styles.link}>Try the Practice IDE</Link>
        </motion.div>
      </div>

      <div className={styles.stage} ref={stageRef}>
        <motion.span className={`${styles.note} ${styles.noteLeft}`} style={{ opacity: noteLeft, y, rotate: -5 }}>
          candidates write &amp; run code
          <svg viewBox="0 0 80 50" aria-hidden="true"><path d="M4 6 C 30 4, 58 14, 70 42 M70 42 l-12 -4 M70 42 l2 -13" /></svg>
        </motion.span>
        <motion.span className={`${styles.note} ${styles.noteRight}`} style={{ opacity: noteRight, y, rotate: 4 }}>
          recruiters review the results
          <svg viewBox="0 0 80 50" aria-hidden="true"><path d="M76 6 C 50 4, 22 14, 10 42 M10 42 l12 -4 M10 42 l-2 -13" /></svg>
        </motion.span>

        <div className={styles.perspective}>
          <motion.div style={{ y, scale, rotateX, transformOrigin: "50% 100%" }}>
            <CodeDemo />
          </motion.div>
        </div>
      </div>
    </section>
  );
}
