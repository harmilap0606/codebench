"use client";

import { motion } from "framer-motion";
import styles from "./logo.module.css";

/** "< • >" mark: brackets draw in, the dot (the candidate) pops. */
export default function Logo({ size = 30, showName = true, animate = true }: { size?: number; showName?: boolean; animate?: boolean }) {
  const draw = (delay: number) => ({
    initial: animate ? { pathLength: 0 } : false,
    animate: { pathLength: 1 },
    transition: { duration: 0.7, delay, ease: [0.22, 1, 0.36, 1] as const },
  });
  return (
    <span className={styles.logo}>
      <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
        <rect width="48" height="48" rx="14" fill="var(--green)" />
        <motion.path d="M19 15 L9 24 L19 33" stroke="var(--on-green)" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" {...draw(0.1)} />
        <motion.path d="M29 15 L39 24 L29 33" stroke="var(--on-green)" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" {...draw(0.3)} />
        <motion.circle cx="24" cy="24" r="3.2" fill="var(--text)" style={{ transformOrigin: "24px 24px" }}
          initial={animate ? { scale: 0 } : false} animate={{ scale: 1 }}
          transition={{ type: "spring", stiffness: 400, damping: 14, delay: 0.8 }} />
      </svg>
      {showName && <span className={styles.name} style={{ fontSize: size * 0.62 }}>CodeBench</span>}
    </span>
  );
}
