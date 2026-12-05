"use client";

import { AnimatePresence, motion } from "framer-motion";
import AuthIllustration from "./auth-illustration";
import styles from "./auth-page.module.css";

const EASE = [0.22, 1, 0.36, 1] as const;

const CAPTIONS = {
  login: "Welcome back. Pick up where you left off.",
  register: "Create a candidate account to take assessments and practice.",
} as const;

/** Side panel: a caption that follows the mode, over an SVG illustration. */
export default function ArtPanel({ mode }: { mode: "login" | "register" }) {
  return (
    <aside className={styles.art}>
      <AuthIllustration />
      <div className={styles.caption} aria-hidden="true">
        <AnimatePresence mode="wait" initial={false}>
          <motion.p key={mode} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.28, ease: EASE }}>
            {CAPTIONS[mode]}
          </motion.p>
        </AnimatePresence>
      </div>
    </aside>
  );
}
