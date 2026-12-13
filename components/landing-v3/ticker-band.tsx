"use client";

import styles from "./ticker-band.module.css";

const ITEMS = [
  "13 LANGUAGES",
  "ISOLATED SANDBOXES",
  "DETERMINISTIC HIDDEN SUITES",
  "SUB-50MS COLD START",
  "MULTI-FILE PROJECT EXAMS",
  "LIVE XTERM TERMINAL",
  "SINGLE-USE INVITE TOKENS",
  "ZERO AI CANDIDATE SCORING",
];

export default function TickerBand() {
  return (
    <div className={styles.band} aria-label="Platform capabilities ticker">
      <div className={styles.track}>
        {[0, 1].map((copyIdx) => (
          <div
            key={copyIdx}
            className={styles.group}
            aria-hidden={copyIdx === 1}
          >
            {ITEMS.map((item) => (
              <span key={`${copyIdx}-${item}`} className={styles.item}>
                <span className={styles.square} aria-hidden="true" />
                <span>{item}</span>
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
