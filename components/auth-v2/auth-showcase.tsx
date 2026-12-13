"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import Sculpture3DCanvas from "@/components/landing-v3/sculpture-3d-canvas";
import styles from "./auth-page.module.css";

type Mode = "login" | "register";

const SCENES = [
  {
    id: "login" as const,
    tag: "01 / WORKSPACE SESSION",
    title: "PICK UP WHERE YOU LEFT OFF",
    copy: "Resume saved Practice IDE drafts, review completed assessments, or manage hiring cohorts from one account.",
    specs: [
      { k: "RUNNER", v: "ISOLATED SANDBOX" },
      { k: "LANGUAGES", v: "13 SUPPORTED" },
      { k: "GRADING", v: "DETERMINISTIC TESTS" },
    ],
  },
  {
    id: "register" as const,
    tag: "02 / CANDIDATE ONBOARDING",
    title: "PROVE YOUR CRAFT IN CODE",
    copy: "Every new account starts ready for browser practice and single-use company assessment invitations.",
    specs: [
      { k: "EDITOR", v: "MONACO MULTI-FILE" },
      { k: "DRAFTS", v: "AUTO-SYNCED" },
      { k: "SCORING", v: "ZERO AI GRADING" },
    ],
  },
] as const;

export default function AuthShowcase({ mode }: { mode: Mode }) {
  const [sceneIdx, setSceneIdx] = useState(mode === "register" ? 1 : 0);

  useEffect(() => {
    setSceneIdx(mode === "register" ? 1 : 0);
  }, [mode]);

  const active = SCENES[sceneIdx];

  return (
    <aside className={styles.showcase} aria-label="CodeBench workspace overview">
      <div className={styles.photoFrame}>
        <div className={styles.showcaseTop}>
          <span className={styles.showcaseTag}>{active.tag}</span>
          <div className={styles.sceneControls} role="tablist" aria-label="Workspace overview scenes">
            {SCENES.map((scene, idx) => {
              const isSelected = idx === sceneIdx;
              return (
                <button
                  key={scene.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-label={scene.id === "login" ? "Show session overview" : "Show onboarding overview"}
                  className={`${styles.sceneDot} ${isSelected ? styles.sceneDotActive : ""}`}
                  onClick={() => setSceneIdx(idx)}
                >
                  0{idx + 1}
                </button>
              );
            })}
          </div>
        </div>

        <div className={styles.artStage}>
          <Sculpture3DCanvas
            width={340}
            height={280}
            compact
            className={styles.artSculpture}
          />
        </div>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={active.id}
            className={styles.photoOverlay}
            initial={{ opacity: 0.3, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0.3, y: -6 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          >
            <div className={styles.photoCaption}>
              <h2 className={styles.captionTitle}>{active.title}</h2>
              <p className={styles.captionMeta}>{active.copy}</p>
            </div>

            <dl className={styles.specList}>
              {active.specs.map((item) => (
                <div key={item.k} className={styles.specRow}>
                  <dt>{item.k}</dt>
                  <dd>{item.v}</dd>
                </div>
              ))}
            </dl>
          </motion.div>
        </AnimatePresence>
      </div>
    </aside>
  );
}
