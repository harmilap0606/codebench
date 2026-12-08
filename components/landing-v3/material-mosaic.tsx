"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { motion, useReducedMotion } from "framer-motion";
import styles from "./material-mosaic.module.css";

const COLS = 8;
const ROWS = 6;
const TOTAL = COLS * ROWS;

const SCENES = [
  {
    id: "workspace",
    num: "01",
    label: "Engineering Studio",
    tag: "Craft · Daily Practice",
    caption: "Every line of practice locks into production instinct.",
    image: "/images/hero-workspace.jpg",
    alt: "Software engineer coding at a sunlit travertine and oak workstation",
  },
  {
    id: "assessment",
    num: "02",
    label: "Live Assessment",
    tag: "Signal · Isolated Sandbox",
    caption: "Deterministic test suites evaluate what you actually build.",
    image: "/images/journey-assessment.jpg",
    alt: "Brushed aluminum laptop and keyboard displaying code in an assessment studio",
  },
  {
    id: "hired",
    num: "03",
    label: "Day One at HQ",
    tag: "Outcome · Offer Accepted",
    caption: "Verified engineering craft opens doors at top teams.",
    image: "/images/journey-hired.jpg",
    alt: "Engineers walking across a sunlit glass skybridge inside a modern technology company headquarters",
  },
] as const;

type Mode = "magnetic" | "explode";

type TileState = {
  x: number;
  y: number;
  rx: number;
  ry: number;
  scale: number;
  radius: number;
};

/**
 * 48-Tile Tactile Material Hover Mosaic:
 * At rest, 48 interlocking material slabs lock seamlessly into one unbroken photograph.
 * Hovering over the stage physically expands the slabs outward in 3D space with damped
 * magnetic wave physics and bevel reflections; moving the cursor away smoothly reassembles
 * the exact original image with zero seam.
 */
export default function MaterialMosaic() {
  const reduce = useReducedMotion();
  const [sceneIdx, setSceneIdx] = useState(0);
  const [mode, setMode] = useState<Mode>("magnetic");
  const [hovering, setHovering] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [failed, setFailed] = useState<Record<string, boolean>>({});

  const gridRef = useRef<HTMLDivElement>(null);
  const tileRefs = useRef<Array<HTMLDivElement | null>>([]);
  const pointerRef = useRef({ active: false, nx: 0.5, ny: 0.5 });
  const modeRef = useRef<Mode>(mode);
  const pinnedRef = useRef(pinned);
  const statesRef = useRef<TileState[]>(
    Array.from({ length: TOTAL }, () => ({ x: 0, y: 0, rx: 0, ry: 0, scale: 1, radius: 0 }))
  );

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    pinnedRef.current = pinned;
  }, [pinned]);

  useEffect(() => {
    if (reduce) return;
    let rafId = 0;

    const tick = () => {
      const p = pointerRef.current;
      const expanded = p.active || pinnedRef.current;
      const curMode = modeRef.current;
      const states = statesRef.current;

      for (let i = 0; i < TOTAL; i++) {
        const col = i % COLS;
        const row = Math.floor(i / COLS);
        const cx = (col + 0.5) / COLS;
        const cy = (row + 0.5) / ROWS;

        let tx = 0;
        let ty = 0;
        let trx = 0;
        let tryVal = 0;
        let tScale = 1;
        let tRadius = 0;

        if (expanded) {
          const fromCx = cx - 0.5;
          const fromCy = cy - 0.5;

          if (curMode === "explode") {
            const biasX = p.active ? (p.nx - 0.5) * 20 : 0;
            const biasY = p.active ? (p.ny - 0.5) * 16 : 0;
            tx = fromCx * 84 + biasX * (0.35 + Math.abs(fromCx));
            ty = fromCy * 64 + biasY * (0.35 + Math.abs(fromCy));
            trx = -fromCy * 24 - (p.active ? (p.ny - 0.5) * 16 : 0);
            tryVal = fromCx * 24 + (p.active ? (p.nx - 0.5) * 16 : 0);
            tScale = 0.84;
            tRadius = 8;
          } else {
            const dx = cx - p.nx;
            const dy = cy - p.ny;
            const dist = Math.hypot(dx, dy);
            const influence = Math.max(0, 1 - dist / 0.54);
            const push = influence * influence * 66;
            const angle = Math.atan2(dy, dx);

            tx = fromCx * 30 + Math.cos(angle) * push;
            ty = fromCy * 24 + Math.sin(angle) * push;
            trx = -Math.sin(angle) * influence * 28 - fromCy * 10;
            tryVal = Math.cos(angle) * influence * 28 + fromCx * 10;
            tScale = 0.92 - influence * 0.1;
            tRadius = 4 + influence * 7;
          }
        }

        const s = states[i];
        const k = expanded ? 0.14 : 0.12;
        s.x += (tx - s.x) * k;
        s.y += (ty - s.y) * k;
        s.rx += (trx - s.rx) * k;
        s.ry += (tryVal - s.ry) * k;
        s.scale += (tScale - s.scale) * k;
        s.radius += (tRadius - s.radius) * k;

        if (
          !expanded &&
          Math.abs(s.x) < 0.03 &&
          Math.abs(s.y) < 0.03 &&
          Math.abs(s.rx) < 0.03 &&
          Math.abs(s.ry) < 0.03 &&
          Math.abs(1 - s.scale) < 0.0006
        ) {
          s.x = 0;
          s.y = 0;
          s.rx = 0;
          s.ry = 0;
          s.scale = 1;
          s.radius = 0;
        }

        const el = tileRefs.current[i];
        if (el) {
          if (s.x === 0 && s.y === 0 && s.scale === 1 && s.rx === 0 && s.ry === 0) {
            el.style.transform = "translate3d(0, 0, 0)";
            el.style.borderRadius = "0px";
          } else {
            el.style.transform = `translate3d(${s.x.toFixed(2)}px, ${s.y.toFixed(2)}px, 0) rotateX(${s.rx.toFixed(2)}deg) rotateY(${s.ry.toFixed(2)}deg) scale(${s.scale.toFixed(4)})`;
            el.style.borderRadius = `${s.radius.toFixed(1)}px`;
          }
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [reduce]);

  const onMove = useCallback((e: PointerEvent<HTMLDivElement>) => {
    const rect = gridRef.current?.getBoundingClientRect();
    if (!rect) return;
    const nx = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const ny = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    pointerRef.current = { active: true, nx, ny };
    setHovering(true);
  }, []);

  const onLeave = useCallback(() => {
    pointerRef.current.active = false;
    setHovering(false);
  }, []);

  const scene = SCENES[sceneIdx];
  const expanded = hovering || pinned;

  return (
    <section className={styles.section} id="material-lab">
      <div className={styles.inner}>
        <div className={styles.head}>
          <p className={styles.kicker}>Interactive material design</p>
          <h2 className={styles.title}>Hover to expand the craft. Step aside to reform the picture.</h2>
          <p className={styles.sub}>
            Forty-eight interlocking tiles build each scene. Sweep your cursor over the surface to
            separate the materials in 3D space—move away and every slab snaps seamlessly back into
            the original image.
          </p>
        </div>

        <div
          className={`${styles.stageOuter} ${expanded ? styles.expanded : ""}`}
          onPointerMove={onMove}
          onPointerEnter={onMove}
          onPointerLeave={onLeave}
        >
          <div className={styles.underlayGrid} aria-hidden="true" />
          <div className={styles.underlayCopy} aria-hidden="true">
            <span className={styles.underlayTag}>{scene.tag}</span>
            <span className={styles.underlayHeading}>{scene.caption}</span>
          </div>

          <div
            ref={gridRef}
            className={styles.mosaicGrid}
            role="img"
            aria-label={scene.alt}
          >
            {Array.from({ length: TOTAL }).map((_, i) => {
              const col = i % COLS;
              const row = Math.floor(i / COLS);
              return (
                <div
                  key={i}
                  ref={(el) => {
                    tileRefs.current[i] = el;
                  }}
                  className={styles.tile}
                >
                  {!failed[scene.id] && (
                    <img
                      src={scene.image}
                      alt=""
                      aria-hidden="true"
                      className={styles.tileImg}
                      referrerPolicy="no-referrer"
                      onError={() => setFailed((prev) => ({ ...prev, [scene.id]: true }))}
                      style={{
                        left: `-${col * 100}%`,
                        top: `-${row * 100}%`,
                      }}
                    />
                  )}
                  <span className={styles.tileGlint} aria-hidden="true" />
                </div>
              );
            })}
          </div>
        </div>

        <div className={styles.dock}>
          <div className={styles.sceneTabs} role="tablist" aria-label="Choose visual scene">
            {SCENES.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={sceneIdx === idx}
                className={`${styles.sceneBtn} ${sceneIdx === idx ? styles.sceneBtnActive : ""}`}
                onClick={() => setSceneIdx(idx)}
              >
                <span className={styles.sceneNum}>{item.num}</span>
                <span>{item.label}</span>
                {sceneIdx === idx && (
                  <motion.span
                    layoutId="mosaic-scene-underline"
                    className={styles.sceneLine}
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                  />
                )}
              </button>
            ))}
          </div>

          <div className={styles.rightTools}>
            <div className={styles.modeGroup} role="tablist" aria-label="Hover physics mode">
              <button
                type="button"
                role="tab"
                aria-selected={mode === "magnetic"}
                className={`${styles.modeBtn} ${mode === "magnetic" ? styles.modeBtnActive : ""}`}
                onClick={() => setMode("magnetic")}
              >
                Magnetic Repel
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "explode"}
                className={`${styles.modeBtn} ${mode === "explode" ? styles.modeBtnActive : ""}`}
                onClick={() => setMode("explode")}
              >
                Exploded 3D
              </button>
            </div>

            <button
              type="button"
              className={styles.holdBtn}
              onClick={() => setPinned((v) => !v)}
              aria-pressed={pinned}
            >
              {pinned ? "Reassemble" : "Hold expanded"}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
