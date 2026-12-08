"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import styles from "./auth-page.module.css";

const EASE = [0.16, 1, 0.3, 1] as const;

type Mode = "login" | "register";

const SCENES = [
  {
    id: "login" as const,
    src: "/images/auth_workspace_studio_1796754777345.jpg",
    alt: "Minimalist travertine engineering desk with a matte black laptop, emerald notebook, ceramic mug, and dappled botanical leaf shadows",
    title: "Pick up right where you left off.",
    meta: "Practice IDE · Timed assessments · Saved drafts",
  },
  {
    id: "register" as const,
    src: "/images/auth_onboarding_studio_1796754777123.jpg",
    alt: "Sunlit modern architectural engineering studio with a matte black mechanical keyboard, brushed metal lamp, and fluted glass refracting botanical greenery",
    title: "A calm space to show your craft.",
    meta: "Multi-file editor · Isolated runners · Private invites",
  },
] as const;

export default function AuthShowcase({ mode }: { mode: Mode }) {
  const reduce = useReducedMotion();
  const [sceneIdx, setSceneIdx] = useState(mode === "register" ? 1 : 0);
  const [failed, setFailed] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setSceneIdx(mode === "register" ? 1 : 0);
  }, [mode]);

  const active = SCENES[sceneIdx];

  return (
    <aside className={styles.showcase} aria-label="CodeBench studio">
      <div className={styles.photoFrame}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={active.id}
            className={styles.photoLayer}
            initial={reduce ? false : { opacity: 0, scale: 1.03 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={reduce ? undefined : { opacity: 0 }}
            transition={{ duration: 0.45, ease: EASE }}
          >
            {!failed[active.id] && (
              <img
                src={active.src}
                alt={active.alt}
                referrerPolicy="no-referrer"
                className={styles.photo}
                onError={() => setFailed((prev) => ({ ...prev, [active.id]: true }))}
              />
            )}
          </motion.div>
        </AnimatePresence>

        {/* Measured bottom contrast scrim leaving the upper 70% of the photograph unobstructed */}
        <div className={styles.photoScrim} aria-hidden="true" />

        <div className={styles.photoOverlay}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={active.id}
              className={styles.photoCaption}
              initial={reduce ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? undefined : { opacity: 0, y: -6 }}
              transition={{ duration: 0.28, ease: EASE }}
            >
              <h2 className={styles.captionTitle}>{active.title}</h2>
              <p className={styles.captionMeta}>{active.meta}</p>
            </motion.div>
          </AnimatePresence>

          <div className={styles.sceneControls} role="tablist" aria-label="Studio scenes">
            {SCENES.map((scene, idx) => {
              const isSelected = idx === sceneIdx;
              return (
                <button
                  key={scene.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-label={scene.id === "login" ? "Show workspace desk scene" : "Show studio interior scene"}
                  className={`${styles.sceneDot} ${isSelected ? styles.sceneDotActive : ""}`}
                  onClick={() => setSceneIdx(idx)}
                />
              );
            })}
          </div>
        </div>
      </div>
    </aside>
  );
}
