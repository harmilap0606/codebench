"use client";

import { useRef } from "react";
import Link from "next/link";
import { motion, useReducedMotion, useScroll, useSpring, useTransform } from "framer-motion";
import Logo from "./logo";
import PillButton from "./pill-button";
import { CONTACT_EMAIL } from "./contact-config";
import styles from "./cta-footer.module.css";

const EASE = [0.22, 1, 0.36, 1] as const;

/**
 * Closing call-to-action and footer.
 * Green block with a big headline (hand-drawn wave underline) and layered hills that rise as it scrolls in
 * (the Lemonade ending), then a dark footer.
 */
export function Cta() {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress: raw } = useScroll({ target: ref, offset: ["start end", "end end"] });
  const progress = useSpring(raw, { stiffness: 70, damping: 22, mass: 0.6, restDelta: 0.0005 });
  const back = useTransform(progress, [0, 1], reduce ? [0, 0] : [70, 0]);
  const mid = useTransform(progress, [0, 1], reduce ? [0, 0] : [120, 0]);
  const front = useTransform(progress, [0, 1], reduce ? [0, 0] : [170, 0]);

  const reveal = (delay: number) => ({
    initial: reduce ? false : { opacity: 0, y: 28 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true, margin: "0px 0px -80px 0px" },
    transition: { duration: 0.8, ease: EASE, delay },
  } as const);

  return (
      <section className={styles.cta} ref={ref}>
        <div className={styles.inner}>
          <motion.h2 className={styles.title} {...reveal(0)}>
            Ready to run your first{" "}
            <span className={styles.wave}>
              assessment?
              <svg viewBox="0 0 300 16" preserveAspectRatio="none" aria-hidden="true">
                <motion.path d="M3 9 C 25 1, 45 17, 75 9 S 125 1, 150 9 S 205 17, 230 9 S 280 1, 297 9"
                  fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round"
                  initial={reduce ? false : { pathLength: 0 }} whileInView={{ pathLength: 1 }}
                  viewport={{ once: true }} transition={{ duration: 1.1, ease: EASE, delay: 0.5 }} />
              </svg>
            </span>
          </motion.h2>
          <motion.p className={styles.lead} {...reveal(0.12)}>
            Create an account to start building one, or open the Practice IDE to try the editor first.
          </motion.p>
          <motion.div className={styles.actions} {...reveal(0.24)}>
            <PillButton href="/register" variant="dark">Get started</PillButton>
            <PillButton href="/practice" variant="light">Try the Practice IDE</PillButton>
          </motion.div>
        </div>

        <div className={styles.hills} aria-hidden="true">
          <motion.svg style={{ y: back }} viewBox="0 0 1440 240" preserveAspectRatio="none">
            <path d="M0 150 L120 90 L230 140 L360 60 L520 150 L640 100 L800 160 L960 70 L1120 140 L1280 90 L1440 150 V240 H0 Z" fill="rgba(16,32,13,.16)" />
          </motion.svg>
          <motion.svg style={{ y: mid }} viewBox="0 0 1440 240" preserveAspectRatio="none">
            <path d="M0 190 L160 130 L300 180 L470 110 L640 190 L820 120 L1000 195 L1180 125 L1320 175 L1440 150 V240 H0 Z" fill="rgba(16,32,13,.34)" />
          </motion.svg>
          <motion.svg style={{ y: front }} viewBox="0 0 1440 240" preserveAspectRatio="none">
            <path d="M0 220 L200 170 L380 215 L560 160 L760 225 L960 165 L1160 220 L1320 185 L1440 215 V240 H0 Z" fill="#10200d" />
          </motion.svg>
        </div>
      </section>
  );
}

export function Footer() {
  return (
      <footer className={styles.footer}>
        <div className={styles.cols}>
          <div className={styles.brand}>
            <Link href="/" aria-label="CodeBench home"><Logo size={34} animate={false} /></Link>
            <p>A recruitment assessment platform for coding and multiple-choice tests.</p>
          </div>
          <nav className={styles.col} aria-label="Product">
            <p className={styles.colTitle}>Product</p>
            <a href="#features">Features</a>
            <a href="#how">How it works</a>
            <a href="#faq">FAQ</a>
            <a href="#contact">Contact us</a>
          </nav>
          <nav className={styles.col} aria-label="Get started">
            <p className={styles.colTitle}>Get started</p>
            <Link href="/register">Create an account</Link>
            <Link href="/login">Sign in</Link>
            <Link href="/practice">Practice IDE</Link>
          </nav>
        </div>
        <div className={styles.bottom}>
          <span>© {new Date().getFullYear()} CodeBench</span>
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        </div>
      </footer>
  );
}

/** Both together (used by the lab preview). */
export default function CtaFooter() {
  return (
    <>
      <Cta />
      <Footer />
    </>
  );
}
