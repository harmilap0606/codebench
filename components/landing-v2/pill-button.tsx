"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import type { ReactNode } from "react";
import styles from "./pill-button.module.css";

type Props = { href: string; children: ReactNode; variant?: "light" | "dark" | "green"; arrow?: boolean };

const MotionLink = motion.create(Link);

/** Pill CTA with a circular arrow. Hover: circle grows and the arrow slides through. */
export default function PillButton({ href, children, variant = "dark", arrow = true }: Props) {
  return (
    <MotionLink href={href} className={`${styles.pill} ${styles[variant]}`}
      initial="rest" whileHover="hover" whileTap={{ scale: 0.97 }}>
      <span>{children}</span>
      {arrow && (
        <motion.span className={styles.dot} aria-hidden="true"
          variants={{ rest: { scale: 1 }, hover: { scale: 1.12 } }}
          transition={{ type: "spring", stiffness: 350, damping: 18 }}>
          <motion.svg width="16" height="16" viewBox="0 0 16 16" fill="none"
            variants={{ rest: { x: 0 }, hover: { x: [0, 14, -14, 0] } }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}>
            <path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </motion.svg>
        </motion.span>
      )}
    </MotionLink>
  );
}
