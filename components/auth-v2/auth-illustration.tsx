"use client";

import { motion, useReducedMotion } from "framer-motion";
import styles from "./auth-page.module.css";

const EASE = [0.22, 1, 0.36, 1] as const;

/**
 * Illustration for the side panel: a developer behind a laptop that carries the CodeBench mark,
 * with a code card, a passed-tests card and a lock badge. Drawn as SVG, no image files.
 * Everything settles in once; nothing loops.
 */
function Scene({ cards }: { cards: boolean }) {
  const reduce = useReducedMotion();
  const rise = (delay: number, dy = 26) => ({
    initial: reduce ? false : { opacity: 0, y: dy },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.8, ease: EASE, delay },
  } as const);

  return (
    <>
      <g transform="translate(0 58)">
        <motion.g {...rise(0)}>
            <rect x="0" y="478" width="480" height="200" fill="#10200d"/>
            <rect x="0" y="478" width="480" height="8" fill="#1d3a19"/>

            <g>
              <path d="M70 478 L62 436 H104 L96 478 Z" fill="#c9744a"/>
              <rect x="58" y="430" width="50" height="10" rx="4" fill="#d98a5f"/>
              <path d="M83 432 C 60 400, 52 372, 66 352 C 82 372, 86 400, 83 432 Z" fill="#2e6b34"/>
              <path d="M83 432 C 100 396, 120 378, 138 380 C 128 404, 108 424, 83 432 Z" fill="#3f8a45"/>
              <path d="M83 432 C 70 410, 40 404, 24 412 C 38 430, 62 436, 83 432 Z" fill="#37793c"/>
            </g>

            <g>
              <rect x="394" y="440" width="38" height="40" rx="8" fill="#fdf8ec"/>
              <path d="M432 450 C 448 450, 448 470, 432 470" fill="none" stroke="#fdf8ec" strokeWidth="6" strokeLinecap="round"/>
              <rect x="394" y="448" width="38" height="8" fill="var(--green)"/>
            </g>
        </motion.g>
        <motion.g {...rise(0.12, 40)}>
            <g>
              <path d="M104 478 V 392 C 104 350, 140 330, 190 326 H 290 C 340 330, 376 350, 376 392 V 478 Z" fill="#fdf8ec"/>
              <path d="M104 478 V 400 C 106 372, 120 356, 140 346 L 140 478 Z" fill="#efe6d2"/>
              <path d="M376 478 V 400 C 374 372, 360 356, 340 346 L 340 478 Z" fill="#efe6d2"/>
              <rect x="224" y="300" width="32" height="34" rx="12" fill="#d79f77"/>
              <circle cx="240" cy="262" r="46" fill="#e8b48c"/>
              <path d="M194 262 C 190 214, 224 196, 250 198 C 280 200, 292 226, 286 258 C 280 238, 262 226, 238 228 C 218 230, 202 242, 194 262 Z" fill="#1b241b"/>
              <path d="M190 262 C 188 206, 292 206, 290 262" fill="none" stroke="#10200d" strokeWidth="9" strokeLinecap="round"/>
              <rect x="180" y="258" width="20" height="40" rx="10" fill="#10200d"/>
              <rect x="280" y="258" width="20" height="40" rx="10" fill="#10200d"/>
              <rect x="184" y="266" width="8" height="24" rx="4" fill="var(--green)"/>
              <rect x="288" y="266" width="8" height="24" rx="4" fill="var(--green)"/>
              <circle cx="224" cy="268" r="4.2" fill="#10200d"/>
              <circle cx="256" cy="268" r="4.2" fill="#10200d"/>
              <path d="M214 255 Q 224 249 234 255" fill="none" stroke="#1b241b" strokeWidth="3" strokeLinecap="round"/>
              <path d="M246 255 Q 256 249 266 255" fill="none" stroke="#1b241b" strokeWidth="3" strokeLinecap="round"/>
              <path d="M226 286 Q 240 298 254 286" fill="none" stroke="#10200d" strokeWidth="3.4" strokeLinecap="round"/>
              <circle cx="212" cy="284" r="6" fill="#e58f7c" opacity=".55"/>
              <circle cx="268" cy="284" r="6" fill="#e58f7c" opacity=".55"/>
            </g>

        </motion.g>
        <motion.g {...rise(0.24, 30)}>
            <g>
              <rect x="128" y="352" width="224" height="132" rx="14" fill="#e3ddcd"/>
              <rect x="128" y="352" width="224" height="132" rx="14" fill="none" stroke="#c9c2ae" strokeWidth="2"/>
              <rect x="108" y="478" width="264" height="10" rx="5" fill="#cfc8b4"/>
              <rect x="216" y="478" width="48" height="5" rx="2.5" fill="#b3ab94"/>
              <g transform="translate(240 418)">
                <rect x="-26" y="-26" width="52" height="52" rx="15" fill="var(--green)"/>
                <path d="M-4 -12 L-16 0 L-4 12" stroke="#10200d" strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
                <path d="M4 -12 L16 0 L4 12" stroke="#10200d" strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
                <circle cx="0" cy="0" r="3.4" fill="#10200d"/>
              </g>
            </g>

            <circle cx="156" cy="476" r="13" fill="#e8b48c"/>
            <circle cx="324" cy="476" r="13" fill="#e8b48c"/>

        </motion.g>
      </g>
      {cards && (
        <>
          <motion.g {...rise(0.5, -24)}>
            <g transform="translate(-14 -8) rotate(-3 110 190)">
              <rect x="36" y="128" width="182" height="136" rx="16" fill="#fdf8ec"/>
              <circle cx="56" cy="148" r="5" fill="#e46a5e"/>
              <circle cx="72" cy="148" r="5" fill="#e6b94f"/>
              <circle cx="88" cy="148" r="5" fill="var(--green)"/>
              <rect x="52" y="168" width="56" height="9" rx="4.5" fill="#2e6b34"/>
              <rect x="116" y="168" width="68" height="9" rx="4.5" fill="#3b7ea1"/>
              <rect x="68" y="188" width="70" height="9" rx="4.5" fill="#10200d" opacity=".78"/>
              <rect x="146" y="188" width="38" height="9" rx="4.5" fill="#a8631f"/>
              <rect x="68" y="208" width="60" height="9" rx="4.5" fill="#2e6b34"/>
              <rect x="136" y="208" width="48" height="9" rx="4.5" fill="#10200d" opacity=".78"/>
              <rect x="52" y="228" width="72" height="9" rx="4.5" fill="#3b7ea1"/>
            </g>

          </motion.g>
          <motion.g {...rise(0.62, -24)}>
            <g transform="translate(22 6) rotate(3 360 215)">
              <rect x="262" y="164" width="164" height="120" rx="16" fill="#ffffff"/>
              <g>
                <circle cx="288" cy="192" r="10" fill="var(--green)"/><path d="M283 192 l4 4 l7 -8" stroke="#fff" strokeWidth="2.8" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
                <rect x="306" y="188" width="76" height="8" rx="4" fill="#d9d4c4"/>
                <circle cx="288" cy="222" r="10" fill="var(--green)"/><path d="M283 222 l4 4 l7 -8" stroke="#fff" strokeWidth="2.8" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
                <rect x="306" y="218" width="58" height="8" rx="4" fill="#d9d4c4"/>
                <circle cx="288" cy="252" r="10" fill="var(--green)"/><path d="M283 252 l4 4 l7 -8" stroke="#fff" strokeWidth="2.8" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
                <rect x="306" y="248" width="68" height="8" rx="4" fill="#d9d4c4"/>
              </g>
            </g>

          </motion.g>
          <motion.g {...rise(0.8, -16)}>

            <g transform="translate(428 152)">
              <circle r="28" fill="#10200d"/>
              <rect x="-11" y="-3" width="22" height="17" rx="4" fill="#fdf8ec"/>
              <path d="M-6 -3 V-8 a6 6 0 0 1 12 0 V-3" fill="none" stroke="#fdf8ec" strokeWidth="3.2" strokeLinecap="round"/>
              <circle cx="0" cy="5" r="2.6" fill="var(--green)"/>
            </g>
          </motion.g>
        </>
      )}
    </>
  );
}

export default function AuthIllustration() {
  return (
    <>
      <svg className={styles.sceneFull} viewBox="0 0 480 640" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <Scene cards />
      </svg>
      <svg className={styles.sceneCompact} viewBox="0 250 480 262" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <Scene cards={false} />
      </svg>
    </>
  );
}
