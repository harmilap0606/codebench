"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import {
  SCULPTURE_SHAPES,
  generateShapeCloud,
  nextSculptureShape,
  projectCloudToScanlines,
  type SculptureShapeId,
  type Vec3,
} from "@/lib/ui/sculpture-3d";
import { playSynth } from "@/lib/ui/synth-sfx";
import styles from "./sculpture-3d-canvas.module.css";

type Sculpture3DCanvasProps = {
  width?: number;
  height?: number;
  compact?: boolean;
  className?: string;
};

export default function Sculpture3DCanvas({
  width = 430,
  height = 460,
  compact = false,
  className = "",
}: Sculpture3DCanvasProps) {
  const reduce = useReducedMotion();
  const [shape, setShape] = useState<SculptureShapeId>("monolith");
  const [morphCount, setMorphCount] = useState(0);
  const [canvasReady, setCanvasReady] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const readoutRef = useRef<HTMLSpanElement | null>(null);

  const clouds = useMemo<Record<SculptureShapeId, Vec3[]>>(
    () => ({
      monolith: generateShapeCloud("monolith"),
      cube: generateShapeCloud("cube"),
      torus: generateShapeCloud("torus"),
      helix: generateShapeCloud("helix"),
    }),
    [],
  );

  const stateRef = useRef({
    fromShape: "monolith" as SculptureShapeId,
    toShape: "monolith" as SculptureShapeId,
    morphStart: 0,
    burstStart: -10000,
    rotX: 0.24,
    rotY: 0.35,
    targetTiltX: 0,
    targetTiltY: 0,
    pointerX: null as number | null,
    pointerY: null as number | null,
  });

  const morphTo = useCallback((next: SculptureShapeId, withSound = true) => {
    const s = stateRef.current;
    s.fromShape = s.toShape;
    s.toShape = next;
    s.morphStart = performance.now();
    s.burstStart = performance.now();
    setShape(next);
    setMorphCount((c) => c + 1);
    if (withSound) playSynth("morph");
  }, []);

  // Allow Command Deck CLI (`morph cube` / `morph torus` etc.) to control the sculpture live
  useEffect(() => {
    const onMorphEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{ shape?: SculptureShapeId }>).detail;
      if (detail?.shape && detail.shape in clouds) {
        morphTo(detail.shape, true);
      }
    };
    window.addEventListener("codebench-morph-shape", onMorphEvent);
    return () => window.removeEventListener("codebench-morph-shape", onMorphEvent);
  }, [clouds, morphTo]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let rafId = 0;
    let lastTime = performance.now();
    let inkColor = getComputedStyle(wrap).color || "#0a0a0a";

    const refreshInk = () => {
      inkColor = getComputedStyle(wrap).color || "#0a0a0a";
    };
    window.addEventListener("codebench-theme-change", refreshInk);

    const drawFrame = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const st = stateRef.current;
      if (!reduce) {
        st.rotY += dt * 0.58;
        st.rotX += ((0.22 + st.targetTiltX * 0.65) - st.rotX) * Math.min(1, dt * 6);
      }
      const activeRotY = st.rotY + st.targetTiltY * 0.9;

      const morphT = Math.min(1, (now - st.morphStart) / 680);
      const burstElapsed = (now - st.burstStart) / 620;
      const burstProgress = burstElapsed >= 0 && burstElapsed <= 1 ? burstElapsed : 0;

      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = inkColor;

      // Subtle architectural crosshairs at corners of the 3D field
      ctx.globalAlpha = 0.24;
      const mark = 6;
      const pad = 16;
      const corners: Array<[number, number]> = [
        [pad, pad],
        [width - pad, pad],
        [pad, height - pad],
        [width - pad, height - pad],
      ];
      for (const [cx, cy] of corners) {
        ctx.fillRect(cx - mark, cy, mark * 2 + 1, 1);
        ctx.fillRect(cx, cy - mark, 1, mark * 2 + 1);
      }

      const slices = projectCloudToScanlines({
        fromCloud: clouds[st.fromShape],
        toCloud: clouds[st.toShape],
        morphT,
        rotX: st.rotX,
        rotY: activeRotY,
        width,
        height,
        rowStep: compact ? 6 : 5,
        burstProgress,
        pointerNormX: st.pointerX,
        pointerNormY: st.pointerY,
      });

      // Layer 1: quantized tonal pixel-block backdrop along the silhouette
      const blockSize = compact ? 14 : 16;
      for (let i = 0; i < slices.length; i += 3) {
        const s = slices[i];
        const qx = Math.floor(s.x / blockSize) * blockSize;
        const qy = Math.floor(s.y / blockSize) * blockSize;
        ctx.globalAlpha = 0.05 + s.depth * 0.08;
        ctx.fillRect(qx, qy, blockSize, blockSize);
        if (s.width > blockSize * 2) {
          const rightBlock = Math.floor((s.x + s.width - blockSize) / blockSize) * blockSize;
          ctx.fillRect(rightBlock, qy, blockSize, blockSize);
        }
      }

      // Layer 2: crisp horizontal CRT scanlines + feathered dissolution edge ticks
      const scanWave = (now / 1000) * 1.4;
      for (let i = 0; i < slices.length; i++) {
        const s = slices[i];
        const beamNorm = ((scanWave * 0.18) % 1.25) - 0.12;
        const distBeam = Math.abs(s.y / height - beamNorm);
        const beamBoost = Math.exp(-(distBeam * distBeam) / 0.008) * 0.25;

        ctx.globalAlpha = Math.min(1, s.opacity + beamBoost);
        ctx.fillRect(s.x, s.y, s.width, s.thickness);

        // Feathered left dissolution ticks on alternating scan rows
        if (i % 2 === 0 && s.x > 26) {
          const tickW = 8 + (i % 4) * 5;
          ctx.globalAlpha = Math.max(0.14, s.opacity * 0.45);
          ctx.fillRect(Math.max(8, s.x - tickW - 6), s.y, tickW, 1.1);
        }
      }

      // Layer 3: iconic solid pixel core & blinking `>_` terminal mark inside the monolith
      const midSlice = slices[Math.floor(slices.length * 0.48)];
      if (midSlice) {
        const coreR = compact ? 22 : 28;
        const coreX = midSlice.x + midSlice.width * 0.52;
        const coreY = midSlice.y - 6;
        ctx.globalAlpha = 0.94;
        for (let dy = -coreR; dy <= coreR; dy += 5) {
          const half = Math.sqrt(Math.max(0, coreR * coreR - dy * dy));
          const qx = Math.round((coreX - half) / 5) * 5;
          const qw = Math.max(10, Math.round((half * 2) / 5) * 5);
          ctx.fillRect(qx, coreY + dy, qw, 5.2);
        }

        // Pixel `>_` glyph below core
        const px = compact ? 5 : 6;
        const gx0 = Math.round(coreX - px * 5);
        const gy0 = Math.round(coreY + coreR + 12);
        const blinkOn = Math.floor(now / 520) % 2 === 0;
        const glyph: Array<[number, number, boolean]> = [
          [0, 0, true],
          [1, 1, true],
          [2, 2, true],
          [1, 3, true],
          [0, 4, true],
          [4, 4, blinkOn],
          [5, 4, blinkOn],
          [6, 4, blinkOn],
        ];
        for (const [gx, gy, visible] of glyph) {
          if (!visible) continue;
          ctx.globalAlpha = 0.95;
          ctx.fillRect(gx0 + gx * px, gy0 + gy * px, px, px);
        }
      }

      ctx.globalAlpha = 1;

      if (readoutRef.current) {
        const degY = String(Math.round(((activeRotY * 180) / Math.PI) % 360 + 360) % 360).padStart(3, "0");
        const degX = String(Math.round(((st.rotX * 180) / Math.PI) % 360 + 360) % 360).padStart(3, "0");
        readoutRef.current.textContent = `ROT ${degY}°/${degX}°`;
      }

      if (!reduce) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    drawFrame(performance.now());
    setCanvasReady(true);

    return () => {
      window.removeEventListener("codebench-theme-change", refreshInk);
      window.cancelAnimationFrame(rafId);
    };
  }, [clouds, compact, height, reduce, width]);

  const ssrFallbackSlices = useMemo(
    () =>
      projectCloudToScanlines({
        fromCloud: clouds.monolith,
        toCloud: clouds.monolith,
        morphT: 1,
        rotX: 0.24,
        rotY: 0.35,
        width,
        height,
        rowStep: compact ? 6 : 5,
      }),
    [clouds.monolith, compact, height, width],
  );

  return (
    <div ref={wrapRef} className={`${styles.wrap} ${compact ? styles.compact : ""} ${className}`}>
      <button
        type="button"
        className={styles.stageBtn}
        data-testid="sculpture-3d"
        data-shape={shape}
        data-morphs={morphCount}
        aria-label={`Interactive 3D monochrome ${shape} sculpture — click to explode and morph to next shape`}
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) return;
          const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
          const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
          stateRef.current.pointerX = nx;
          stateRef.current.pointerY = ny;
          stateRef.current.targetTiltY = (nx - 0.5) * 1.4;
          stateRef.current.targetTiltX = (ny - 0.5) * 1.1;
        }}
        onPointerLeave={() => {
          stateRef.current.pointerX = null;
          stateRef.current.pointerY = null;
          stateRef.current.targetTiltX = 0;
          stateRef.current.targetTiltY = 0;
        }}
        onClick={() => morphTo(nextSculptureShape(shape))}
      >
        {!canvasReady && (
          <svg
            className={styles.fallbackSvg}
            viewBox={`0 0 ${width} ${height}`}
            fill="none"
            aria-hidden="true"
          >
            {ssrFallbackSlices.map((s, idx) => (
              <rect
                key={idx}
                x={s.x}
                y={s.y}
                width={s.width}
                height={s.thickness}
                fill="currentColor"
                fillOpacity={s.opacity}
              />
            ))}
          </svg>
        )}

        <canvas
          ref={canvasRef}
          className={`${styles.canvas} ${canvasReady ? styles.canvasVisible : ""}`}
          style={{ aspectRatio: `${width} / ${height}` }}
          aria-hidden="true"
        />

        <span className={styles.hud} aria-hidden="true">
          <span className={styles.hudDot} />
          <span ref={readoutRef}>ROT 020°/014°</span>
          <span className={styles.hudSep}>CLICK TO MORPH</span>
        </span>
      </button>

      <div className={styles.morphDeck} role="group" aria-label="3D sculpture shape presets">
        {SCULPTURE_SHAPES.map((item) => {
          const active = item.id === shape;
          return (
            <button
              key={item.id}
              type="button"
              className={`${styles.morphBtn} ${active ? styles.morphBtnActive : ""}`}
              aria-pressed={active}
              onClick={() => morphTo(item.id)}
            >
              <span className={styles.morphCode}>{item.code}</span>
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
