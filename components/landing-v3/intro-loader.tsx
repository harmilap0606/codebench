"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import styles from "./intro-loader.module.css";

type Props = {
  replayCount: number;
  onComplete?: () => void;
};

/**
 * Seamless expanding-'o' portal intro:
 * 1. "CodeBench" rises cleanly on an obsidian veil.
 * 2. At the exact bounding center of the letter 'o', a pixel-synchronized SVG ring + circular
 *    mask cutout takes over and expands smoothly past all four corners of the viewport,
 *    revealing the live landing page directly from inside the 'o' and unmounting immediately
 *    once the ring clears the screen—leaving zero lingering 'o'.
 */
export default function IntroLoader({ replayCount, onComplete }: Props) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const oRef = useRef<HTMLSpanElement>(null);
  const rafRef = useRef<number | null>(null);
  const [phase, setPhase] = useState<"visible" | "expanding" | "gone">("visible");
  const [portal, setPortal] = useState({
    cx: 720,
    cy: 450,
    r: 0,
    strokeW: 10,
  });
  const [viewport, setViewport] = useState({ w: 1440, h: 900 });

  const finish = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (typeof document !== "undefined") {
      document.body.style.overflow = "";
    }
    setPhase("gone");
    onComplete?.();
  }, [onComplete]);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      finish();
      return;
    }

    setPhase("visible");
    const box = overlayRef.current?.getBoundingClientRect();
    const initW = box?.width || window.innerWidth;
    const initH = box?.height || window.innerHeight;
    setViewport({ w: initW, h: initH });
    setPortal({ cx: initW / 2, cy: initH / 2, r: 0, strokeW: 10 });

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const startTimer = window.setTimeout(() => {
      const overlayBox = overlayRef.current?.getBoundingClientRect();
      const vw = overlayBox?.width || window.innerWidth;
      const vh = overlayBox?.height || window.innerHeight;
      const offsetX = overlayBox?.left ?? 0;
      const offsetY = overlayBox?.top ?? 0;
      setViewport({ w: vw, h: vh });

      const rect = oRef.current?.getBoundingClientRect();
      // Anchor directly on the lowercase 'o' inside the dead-centered CodeBench wordmark
      const cx = rect ? rect.left - offsetX + rect.width * 0.5 : vw * 0.42;
      const cy = rect ? rect.top - offsetY + rect.height * 0.55 : vh * 0.5;

      const startR = rect ? Math.max(9, rect.width * 0.34) : 14;
      const baseStroke = rect ? Math.max(5.5, rect.width * 0.17) : 9;

      // Expand from the 'o' past the furthest viewport corner + stroke margin
      const maxR =
        Math.max(
          Math.hypot(cx, cy),
          Math.hypot(vw - cx, cy),
          Math.hypot(cx, vh - cy),
          Math.hypot(vw - cx, vh - cy)
        ) + 110;

      setPortal({ cx, cy, r: startR, strokeW: baseStroke });
      setPhase("expanding");

      const duration = 880;
      const t0 = performance.now();

      const step = (now: number) => {
        const raw = Math.min(1, (now - t0) / duration);
        // Smooth exponential acceleration for the expanding aperture radius directly from 'o'
        const radiusEase =
          raw < 0.5
            ? 8 * raw * raw * raw * raw
            : 1 - Math.pow(-2 * raw + 2, 4) / 2;

        const r = startR + (maxR - startR) * radiusEase;
        const strokeW = baseStroke + radiusEase * 24;

        setPortal({ cx, cy, r, strokeW });

        if (raw < 1) {
          rafRef.current = requestAnimationFrame(step);
        } else {
          document.body.style.overflow = prevOverflow;
          setPhase("gone");
          onComplete?.();
        }
      };

      rafRef.current = requestAnimationFrame(step);
    }, 600);

    const failsafeTimer = window.setTimeout(() => {
      finish();
    }, 2400);

    return () => {
      window.clearTimeout(startTimer);
      window.clearTimeout(failsafeTimer);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      document.body.style.overflow = prevOverflow;
    };
  }, [replayCount, onComplete, finish]);

  if (phase === "gone") return null;

  const isExpanding = phase === "expanding";
  const maskId = `cb-portal-mask-${replayCount}`;

  return (
    <div
      ref={overlayRef}
      className={styles.overlay}
      role="presentation"
      onClick={finish}
    >
      <svg
        className={styles.veilSvg}
        viewBox={`0 0 ${viewport.w} ${viewport.h}`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <mask id={maskId}>
            <rect width={viewport.w} height={viewport.h} fill="#ffffff" />
            {isExpanding && portal.r > 0 && (
              <circle cx={portal.cx} cy={portal.cy} r={portal.r} fill="#000000" />
            )}
          </mask>
        </defs>

        {/* Obsidian curtain with live circular portal cut directly through the 'o' */}
        <rect
          width={viewport.w}
          height={viewport.h}
          fill="#0a0d0b"
          mask={`url(#${maskId})`}
        />

        {/* The expanding 'o' ring itself, locked 1:1 with the portal opening edge */}
        {isExpanding && portal.r > 0 && (
          <circle
            cx={portal.cx}
            cy={portal.cy}
            r={portal.r}
            fill="none"
            stroke="#22c58b"
            strokeWidth={portal.strokeW}
          />
        )}
      </svg>

      <div className={styles.wordmarkStage} aria-hidden="true">
        <span className={`${styles.chunk} ${isExpanding ? styles.chunkDriftLeft : ""}`}>
          <span className={`${styles.letterSpan} ${styles.letterC}`}>C</span>
        </span>

        <span ref={oRef} className={styles.oSlot}>
          <span className={`${styles.oGlyph} ${isExpanding ? styles.oGlyphHidden : ""}`}>
            o
          </span>
        </span>

        <span className={`${styles.chunk} ${isExpanding ? styles.chunkDriftRight : ""}`}>
          <span className={`${styles.letterSpan} ${styles.letterRest}`}>deBench</span>
        </span>
      </div>
    </div>
  );
}
