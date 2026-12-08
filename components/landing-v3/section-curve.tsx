"use client";

import { motion, useReducedMotion } from "framer-motion";
import styles from "./section-curve.module.css";

type Props = {
  from: string;
  to: string;
  variant?: "wave" | "arch" | "ribbon";
  accent?: boolean;
};

const SHAPES = {
  wave: {
    curve: "M0,44 C260,88 520,4 820,46 C1090,84 1280,22 1440,38",
    bottomFill: "M0,44 C260,88 520,4 820,46 C1090,84 1280,22 1440,38 L1440,90 L0,90 Z",
    topFill: "M0,0 L1440,0 L1440,38 C1280,22 1090,84 820,46 C520,4 260,88 0,44 Z",
  },
  arch: {
    curve: "M0,66 C340,10 680,82 1040,26 C1220,-2 1345,28 1440,54",
    bottomFill: "M0,66 C340,10 680,82 1040,26 C1220,-2 1345,28 1440,54 L1440,90 L0,90 Z",
    topFill: "M0,0 L1440,0 L1440,54 C1345,28 1220,-2 1040,26 C680,82 340,10 0,66 Z",
  },
  ribbon: {
    curve: "M0,26 C320,86 640,8 980,58 C1190,88 1330,36 1440,18",
    bottomFill: "M0,26 C320,86 640,8 980,58 C1190,88 1330,36 1440,18 L1440,90 L0,90 Z",
    topFill: "M0,0 L1440,0 L1440,18 C1330,36 1190,88 980,58 C640,8 320,86 0,26 Z",
  },
};

/**
 * Non-straight organic SVG section divider with a scroll-drawn emerald accent contour.
 * Automatically renders topFill when transitioning into a transparent canvas so ambient
 * background lines remain visible underneath.
 */
export default function SectionCurve({ from, to, variant = "wave", accent = true }: Props) {
  const reduce = useReducedMotion();
  const shape = SHAPES[variant];
  const toTransparent = to === "transparent";

  return (
    <div
      className={styles.divider}
      style={{ background: toTransparent ? "transparent" : from }}
      aria-hidden="true"
    >
      <svg className={styles.svg} viewBox="0 0 1440 90" preserveAspectRatio="none">
        <path d={toTransparent ? shape.topFill : shape.bottomFill} fill={toTransparent ? from : to} />
        {accent && (
          <motion.path
            d={shape.curve}
            fill="none"
            stroke="var(--v3-accent)"
            strokeWidth="2.8"
            strokeOpacity="0.34"
            strokeLinecap="round"
            initial={reduce ? false : { pathLength: 0 }}
            whileInView={{ pathLength: 1 }}
            viewport={{ once: true, margin: "0px 0px -30px 0px" }}
            transition={{ duration: 1.0, ease: [0.22, 1, 0.36, 1] }}
          />
        )}
      </svg>
    </div>
  );
}
