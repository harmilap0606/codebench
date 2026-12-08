"use client";

import { useId } from "react";
import { motion } from "framer-motion";
import styles from "./logo.module.css";

type MarkProps = {
  size?: number;
  animate?: boolean;
};

/**
 * Bespoke architectural CodeBench mark:
 * A chamfered ivory "C" workbench frame enclosing two stepped emerald
 * execution/benchmark bars (forming a subtle "B" silhouette) on a deep
 * obsidian-emerald beveled tile.
 */
export function BrandMark({ size = 30, animate = false }: MarkProps) {
  const uid = useId().replace(/:/g, "");
  const gradId = `cb-tile-${uid}`;
  const sheenId = `cb-sheen-${uid}`;

  const frameAnim = animate
    ? {
        initial: { pathLength: 0, opacity: 0.4 },
        animate: { pathLength: 1, opacity: 1 },
        transition: { duration: 0.65, ease: [0.22, 1, 0.36, 1] as const },
      }
    : {};

  const barAnim = (delay: number) =>
    animate
      ? {
          initial: { scaleX: 0, opacity: 0 },
          animate: { scaleX: 1, opacity: 1 },
          transition: { duration: 0.42, delay, ease: [0.22, 1, 0.36, 1] as const },
        }
      : {};

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      className={styles.markSvg}
    >
      <defs>
        <linearGradient id={gradId} x1="4" y1="2" x2="36" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#144531" />
          <stop offset="52%" stopColor="#0b2419" />
          <stop offset="100%" stopColor="#07140e" />
        </linearGradient>
        <linearGradient id={sheenId} x1="6" y1="1" x2="34" y2="1" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#a7f3d0" stopOpacity="0" />
          <stop offset="50%" stopColor="#a7f3d0" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#a7f3d0" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Architectural beveled tile */}
      <rect
        x="0.75"
        y="0.75"
        width="38.5"
        height="38.5"
        rx="9.5"
        fill={`url(#${gradId})`}
        stroke="rgba(52, 211, 153, 0.38)"
        strokeWidth="1.25"
      />
      <path d="M9 1.5 H31" stroke={`url(#${sheenId})`} strokeWidth="1" strokeLinecap="round" />

      {/* Outer chamfered "C" frame */}
      <motion.path
        d="M27.5 11.5 H14.5 L10.5 15.5 V24.5 L14.5 28.5 H27.5"
        stroke="#f4f7f5"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        {...frameAnim}
      />

      {/* Inner stepped benchmark / "B" bars */}
      <motion.rect
        x="17.2"
        y="15.8"
        width="13.2"
        height="3.2"
        rx="1.6"
        fill="#34d399"
        style={{ transformOrigin: "17.2px 17.4px" }}
        {...barAnim(0.28)}
      />
      <motion.rect
        x="17.2"
        y="21"
        width="9.2"
        height="3.2"
        rx="1.6"
        fill="#a7f3d0"
        style={{ transformOrigin: "17.2px 22.6px" }}
        {...barAnim(0.4)}
      />
    </svg>
  );
}

export default function Logo({
  size = 30,
  showName = true,
  animate = true,
}: {
  size?: number;
  showName?: boolean;
  animate?: boolean;
}) {
  return (
    <span className={styles.logo}>
      <BrandMark size={size} animate={animate} />
      {showName && (
        <span className={styles.name} style={{ fontSize: Math.round(size * 0.68) }}>
          C<span className={styles.accentO}>o</span>deBench
        </span>
      )}
    </span>
  );
}
