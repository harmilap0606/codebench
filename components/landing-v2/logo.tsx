"use client";

import styles from "./logo.module.css";

type MarkProps = {
  size?: number;
  animate?: boolean;
};

/**
 * Monochrome 1-bit pixel architectural CodeBench mark:
 * Crisp pixel-block "C" enclosure with two stepped execution bars.
 */
export function BrandMark({ size = 28 }: MarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={styles.markSvg}
    >
      <rect width="32" height="32" rx="3" className={styles.tile} />
      {/* Pixel "C" frame */}
      <rect x="7" y="7" width="14" height="3" className={styles.fg} />
      <rect x="5" y="10" width="3" height="12" className={styles.fg} />
      <rect x="7" y="22" width="14" height="3" className={styles.fg} />
      {/* Stepped pixel benchmark bars */}
      <rect x="13" y="13" width="13" height="3" className={styles.fg} />
      <rect x="13" y="18" width="9" height="3" className={styles.fgMuted} />
    </svg>
  );
}

export default function Logo({
  size = 28,
  showName = true,
}: {
  size?: number;
  showName?: boolean;
  animate?: boolean;
}) {
  return (
    <span className={styles.logo}>
      <BrandMark size={size} />
      {showName && (
        <span className={styles.name} style={{ fontSize: Math.max(15, Math.round(size * 0.62)) }}>
          CODEBENCH
        </span>
      )}
    </span>
  );
}
