"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import { buildCodebenchScanlineArt } from "@/lib/ui/scanline-art";
import { computeScanlineDisplacement } from "@/lib/ui/kinetic-math";
import styles from "./scanline-sculpture.module.css";

type ScanlineSculptureProps = {
  width?: number;
  height?: number;
  rowStep?: number;
  className?: string;
  showHud?: boolean;
};

export default function ScanlineSculpture({
  width = 420,
  height = 520,
  rowStep = 6,
  className = "",
  showHud = true,
}: ScanlineSculptureProps) {
  const reduce = useReducedMotion();
  const sculpture = useMemo(
    () => buildCodebenchScanlineArt(width, height, rowStep),
    [width, height, rowStep],
  );

  const svgRef = useRef<SVGSVGElement | null>(null);
  const lineRefs = useRef<Array<SVGRectElement | null>>([]);
  const blockRefs = useRef<Array<SVGRectElement | null>>([]);
  const coordsRef = useRef<HTMLSpanElement | null>(null);

  const pointerRef = useRef<{ x: number | null; y: number | null }>({ x: null, y: null });
  const shockRef = useRef<{ start: number | null; originY: number }>({
    start: null,
    originY: height * 0.5,
  });

  const [pulseCount, setPulseCount] = useState(0);
  const [hovered, setHovered] = useState(false);

  useEffect(() => {
    if (reduce) return;

    let rafId = 0;
    const startTime = performance.now();
    const shockDurationMs = 900;

    const tick = (now: number) => {
      const elapsedSec = (now - startTime) / 1000;
      const ptr = pointerRef.current;

      let shockProgress: number | null = null;
      if (shockRef.current.start !== null) {
        const p = (now - shockRef.current.start) / shockDurationMs;
        if (p >= 1) {
          shockRef.current.start = null;
        } else {
          shockProgress = p;
        }
      }

      // Update scanlines directly via DOM attributes (zero React re-renders)
      const lines = sculpture.lines;
      for (let i = 0; i < lines.length; i++) {
        const el = lineRefs.current[i];
        if (!el) continue;
        const seg = lines[i];
        const motion = computeScanlineDisplacement({
          lineY: seg.y,
          sculptureHeight: sculpture.height,
          wavePhase: elapsedSec,
          pointerY: ptr.y,
          pointerX: ptr.x,
          shockwaveProgress: shockProgress,
          shockwaveOriginY: shockRef.current.originY,
          maxShift: 18,
        });

        const nextX = Math.max(4, seg.x + motion.dx);
        const nextW = Math.max(8, seg.width + motion.extraWidth);
        const nextOpacity = Math.min(1, seg.opacity + motion.opacityBoost);

        el.setAttribute("x", nextX.toFixed(2));
        el.setAttribute("width", nextW.toFixed(2));
        el.setAttribute("fill-opacity", nextOpacity.toFixed(3));
      }

      // Subtle quantized shimmer on background contour blocks + terminal glyph
      const blocks = sculpture.blocks;
      for (let i = 0; i < blocks.length; i++) {
        const el = blockRefs.current[i];
        if (!el) continue;
        const blk = blocks[i];
        const isGlyph = blk.id.startsWith("glyph-");
        if (isGlyph) {
          // Blink underscore of `>_` prompt glyph
          if (blk.id.startsWith("glyph-4-") || blk.id.startsWith("glyph-5-") || blk.id.startsWith("glyph-6-")) {
            const blinkOn = Math.floor(elapsedSec * 2) % 2 === 0;
            el.setAttribute("fill-opacity", blinkOn ? "0.95" : "0.18");
          }
          continue;
        }
        const wave = Math.sin(elapsedSec * 1.4 + blk.y * 0.025 + blk.x * 0.015) * 0.035;
        const nextOp = Math.max(0.02, Math.min(0.28, blk.opacity + wave));
        el.setAttribute("fill-opacity", nextOp.toFixed(3));
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [reduce, sculpture]);

  function updatePointer(clientX: number, clientY: number) {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const normX = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const localY = Math.max(0, Math.min(sculpture.height, ((clientY - rect.top) / rect.height) * sculpture.height));
    pointerRef.current = { x: normX, y: localY };

    if (coordsRef.current) {
      const px = String(Math.round(normX * sculpture.width)).padStart(3, "0");
      const py = String(Math.round(localY)).padStart(3, "0");
      coordsRef.current.textContent = `X:${px} Y:${py}`;
    }
  }

  function handlePointerLeave() {
    setHovered(false);
    pointerRef.current = { x: null, y: null };
    if (coordsRef.current) {
      coordsRef.current.textContent = "SCAN // AUTO";
    }
  }

  function triggerPulse(clientY?: number) {
    const svg = svgRef.current;
    let originY = sculpture.height * 0.5;
    if (svg && typeof clientY === "number") {
      const rect = svg.getBoundingClientRect();
      if (rect.height > 0) {
        originY = Math.max(0, Math.min(sculpture.height, ((clientY - rect.top) / rect.height) * sculpture.height));
      }
    }
    shockRef.current = { start: performance.now(), originY };
    setPulseCount((c) => c + 1);
  }

  return (
    <div className={`${styles.wrap} ${className}`}>
      <button
        type="button"
        className={styles.trigger}
        data-testid="scanline-sculpture"
        data-pulses={pulseCount}
        aria-label="Interact with CodeBench scanline monolith — click to trigger monochrome scan pulse"
        onPointerEnter={(e) => {
          setHovered(true);
          updatePointer(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => updatePointer(e.clientX, e.clientY)}
        onPointerLeave={handlePointerLeave}
        onClick={(e) => triggerPulse(e.clientY)}
      >
        <svg
          ref={svgRef}
          className={styles.svg}
          viewBox={`0 0 ${sculpture.width} ${sculpture.height}`}
          fill="none"
          aria-hidden="true"
        >
          <g>
            {sculpture.blocks.map((blk, i) => (
              <rect
                key={blk.id}
                ref={(node) => {
                  blockRefs.current[i] = node;
                }}
                x={blk.x}
                y={blk.y}
                width={blk.size}
                height={blk.size}
                fill="currentColor"
                fillOpacity={blk.opacity}
              />
            ))}
          </g>
          <g>
            {sculpture.lines.map((seg, i) => (
              <rect
                key={seg.id}
                ref={(node) => {
                  lineRefs.current[i] = node;
                }}
                x={seg.x}
                y={seg.y}
                width={seg.width}
                height={seg.height}
                fill="currentColor"
                fillOpacity={seg.opacity}
              />
            ))}
          </g>
        </svg>

        {showHud && (
          <span className={`${styles.hud} ${hovered ? styles.hudActive : ""}`} aria-hidden="true">
            <span className={styles.hudDot} />
            <span ref={coordsRef}>SCAN // AUTO</span>
            <span className={styles.hudHint}>
              {pulseCount > 0 ? `PULSE #${pulseCount}` : "CLICK TO PULSE"}
            </span>
          </span>
        )}
      </button>
    </div>
  );
}
