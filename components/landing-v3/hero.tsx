"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import { scrambleTextFrame } from "@/lib/ui/kinetic-math";
import {
  ARENA_CHALLENGES,
  evaluateArenaChallenge,
  type ArenaRunResult,
} from "@/lib/ui/sandbox-evaluator";
import { playSynth } from "@/lib/ui/synth-sfx";
import VsCodeEditor from "@/components/theme-preview/vscode-editor";
import Sculpture3DCanvas from "./sculpture-3d-canvas";
import styles from "./hero.module.css";

const HEADLINE_TOP = "CODEBENCH";
const HEADLINE_BOTTOM = "HIRE ON CODE";

const BURST_PIXELS = [
  { dx: -52, dy: -34, size: 5, delay: 0 },
  { dx: -28, dy: -46, size: 4, delay: 30 },
  { dx: 8, dy: -48, size: 6, delay: 15 },
  { dx: 42, dy: -36, size: 5, delay: 40 },
  { dx: 64, dy: -12, size: 4, delay: 20 },
  { dx: -64, dy: -8, size: 4, delay: 25 },
  { dx: -44, dy: 28, size: 5, delay: 45 },
  { dx: 36, dy: 26, size: 5, delay: 35 },
  { dx: 0, dy: 38, size: 4, delay: 50 },
];

export default function Hero() {
  const reduce = useReducedMotion();
  const [challengeIdx, setChallengeIdx] = useState(0);
  const [buffers, setBuffers] = useState<Record<string, string>>(() =>
    Object.fromEntries(ARENA_CHALLENGES.map((c) => [c.id, c.starterCode])),
  );
  const [runResult, setRunResult] = useState<ArenaRunResult>(() =>
    evaluateArenaChallenge(ARENA_CHALLENGES[0], ARENA_CHALLENGES[0].starterCode),
  );
  const [running, setRunning] = useState(false);
  const [runProgress, setRunProgress] = useState(100);
  const [burstKey, setBurstKey] = useState(0);
  const [headlineTop, setHeadlineTop] = useState(HEADLINE_TOP);
  const [headlineBottom, setHeadlineBottom] = useState(HEADLINE_BOTTOM);

  const foldRef = useRef<HTMLDivElement | null>(null);
  const timersRef = useRef<number[]>([]);
  const scrambleRafRef = useRef<number>(0);
  const scrambleSeedRef = useRef(1);

  const challenge = ARENA_CHALLENGES[challengeIdx];
  const code = buffers[challenge.id] ?? challenge.starterCode;

  function clearRunTimers() {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }

  useEffect(() => {
    return () => {
      clearRunTimers();
      if (scrambleRafRef.current) {
        window.cancelAnimationFrame(scrambleRafRef.current);
      }
    };
  }, []);

  function triggerHeadlineDecode() {
    if (reduce) return;
    playSynth("tick");
    if (scrambleRafRef.current) {
      window.cancelAnimationFrame(scrambleRafRef.current);
    }
    const seed = ++scrambleSeedRef.current;
    const start = performance.now();
    const duration = 380;

    const frame = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      setHeadlineTop(scrambleTextFrame(HEADLINE_TOP, p, seed));
      setHeadlineBottom(
        scrambleTextFrame(HEADLINE_BOTTOM, Math.max(0, p * 1.15 - 0.15), seed + 7),
      );
      if (p < 1) {
        scrambleRafRef.current = window.requestAnimationFrame(frame);
      }
    };

    scrambleRafRef.current = window.requestAnimationFrame(frame);
  }

  function executeBuffer(targetChallenge = challenge, targetCode = code) {
    clearRunTimers();
    playSynth("run");
    setRunning(true);
    setRunProgress(22);

    const evaluated = evaluateArenaChallenge(targetChallenge, targetCode);

    timersRef.current.push(
      window.setTimeout(() => setRunProgress(68), 110),
      window.setTimeout(() => {
        setRunResult(evaluated);
        setRunProgress(100);
        setRunning(false);
        if (evaluated.ok) {
          setBurstKey((k) => k + 1);
          playSynth("pass");
        } else {
          playSynth("fail");
        }
      }, 240),
    );
  }

  function handleSelectChallenge(idx: number) {
    clearRunTimers();
    playSynth("tick");
    const next = ARENA_CHALLENGES[idx];
    const nextCode = buffers[next.id] ?? next.starterCode;
    setChallengeIdx(idx);
    setRunning(false);
    setRunProgress(100);
    setRunResult(evaluateArenaChallenge(next, nextCode));
  }

  function handleCodeChange(nextVal: string) {
    setBuffers((prev) => ({ ...prev, [challenge.id]: nextVal }));
  }

  function handleBreakCode() {
    handleCodeChange(challenge.brokenCode);
    executeBuffer(challenge, challenge.brokenCode);
  }

  function handleSolveCode() {
    handleCodeChange(challenge.solutionCode);
    executeBuffer(challenge, challenge.solutionCode);
  }

  function openCommandDeck() {
    playSynth("open");
    window.dispatchEvent(new Event("codebench-open-cmd"));
  }

  return (
    <section className={styles.hero} id="top">
      <div
        ref={foldRef}
        className={styles.foldBand}
        onPointerMove={(e) => {
          const el = foldRef.current;
          if (!el) return;
          const rect = el.getBoundingClientRect();
          el.style.setProperty("--mx", `${Math.round(e.clientX - rect.left)}px`);
          el.style.setProperty("--my", `${Math.round(e.clientY - rect.top)}px`);
          el.style.setProperty("--grid-alpha", "1");
        }}
        onPointerLeave={() => {
          foldRef.current?.style.setProperty("--grid-alpha", "0");
        }}
      >
        <div className={styles.magneticGrid} aria-hidden="true" />
        <div className={styles.foldInner}>
          <div className={styles.copyCol}>
            <h1
              className={styles.title}
              onMouseEnter={triggerHeadlineDecode}
              onClick={triggerHeadlineDecode}
              title="Hover or click to decode"
            >
              <span className={styles.titleLine}>{headlineTop}</span>
              <span className={styles.titleLine}>
                {headlineBottom}
                <span className={styles.pixelCaret} aria-hidden="true">█</span>
              </span>
            </h1>

            <p className={styles.sub}>
              CodeBench runs your practice IDE, timed exams, and hidden test suites in isolated sandboxes.
            </p>

            <div className={styles.actions}>
              <Link href="/register" className={styles.primaryBtn}>
                Start Free
              </Link>
              <Link href="/practice" className={styles.secondaryLink}>
                <span>Open Practice IDE</span>
                <span className={styles.chevron} aria-hidden="true">&gt;</span>
              </Link>
            </div>

            <div className={styles.metaStrip}>
              <span className={styles.metaItem}>
                <span className={styles.liveSquare} aria-hidden="true" />
                <span>13 languages</span>
              </span>
              <span className={styles.pixelSep} aria-hidden="true" />
              <span>Isolated runners</span>
              <span className={styles.pixelSep} aria-hidden="true" />
              <button
                type="button"
                className={styles.cmdHintBtn}
                onClick={openCommandDeck}
              >
                Press ⌘K · Terminal
              </button>
            </div>
          </div>

          <div className={styles.artCol}>
            <Sculpture3DCanvas width={430} height={440} />
          </div>
        </div>
      </div>

      <div className={styles.stageBand}>
        <div className={styles.stageInner}>
          <div className={styles.window}>
            <div className={styles.windowBar}>
              <div className={styles.modeTabs} role="tablist" aria-label="Playable benchmark challenges">
                {ARENA_CHALLENGES.map((item, idx) => {
                  const isActive = challengeIdx === idx;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      className={`${styles.modeTab} ${isActive ? styles.modeTabActive : ""}`}
                      onClick={() => handleSelectChallenge(idx)}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="hero-mode-tab-fill"
                          className={styles.modeTabFill}
                          transition={{ type: "spring", stiffness: 520, damping: 38 }}
                        />
                      )}
                      <span className={styles.modeTabLabel}>{item.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className={styles.windowActions}>
                <button
                  type="button"
                  className={styles.bugBtn}
                  onClick={handleBreakCode}
                >
                  Break it
                </button>
                <button
                  type="button"
                  className={styles.solveBtn}
                  onClick={handleSolveCode}
                >
                  Auto-solve
                </button>
                <button
                  type="button"
                  className={styles.runBtn}
                  onClick={() => executeBuffer()}
                >
                  {running ? "Running..." : "Run suite ⌘↵"}
                </button>
              </div>
            </div>

            <div className={styles.progressTrack} aria-hidden="true">
              <div
                className={`${styles.progressFill} ${!runResult.ok && !running ? styles.progressFail : ""}`}
                style={{ transform: `scaleX(${runProgress / 100})` }}
              />
            </div>

            <div className={styles.windowBody}>
              <div className={styles.leftPane}>
                <div>
                  <div className={styles.kickerRow}>
                    <span className={styles.paneLabel}>{challenge.kicker}</span>
                    {runResult.ok && !running && (
                      <span key={burstKey} className={styles.verifiedStamp}>
                        VERIFIED {runResult.passedCount}/{runResult.totalCount}
                        {burstKey > 0 && !reduce && (
                          <span className={styles.burstOrigin} aria-hidden="true">
                            {BURST_PIXELS.map((p, idx) => (
                              <span
                                key={idx}
                                className={styles.burstPixel}
                                style={{
                                  width: p.size,
                                  height: p.size,
                                  ["--dx" as string]: `${p.dx}px`,
                                  ["--dy" as string]: `${p.dy}px`,
                                  animationDelay: `${p.delay}ms`,
                                }}
                              />
                            ))}
                          </span>
                        )}
                      </span>
                    )}
                  </div>
                  <h2 className={styles.paneTitle}>{challenge.title}</h2>
                  <p className={styles.paneDesc}>{challenge.desc}</p>
                </div>

                <div className={styles.caseList}>
                  {runResult.compileError ? (
                    <div className={styles.compileErrBox} role="alert">
                      <strong>COMPILER / GUARD ERROR</strong>
                      <span>{runResult.compileError}</span>
                    </div>
                  ) : (
                    runResult.cases.map((c) => (
                      <div
                        key={c.name}
                        className={`${styles.caseRow} ${!c.passed ? styles.caseRowFail : ""}`}
                      >
                        <div className={styles.caseMain}>
                          <span className={styles.caseName}>{c.name}</span>
                          {!c.passed && (
                            <span className={styles.caseDiff}>
                              exp {c.expected} · got {c.actual}
                            </span>
                          )}
                        </div>
                        <span className={c.passed ? styles.casePass : styles.caseFail}>
                          {running ? "..." : c.passed ? `PASS ${c.durationMs}ms` : "FAIL"}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className={styles.rightPane}>
                <div className={styles.editorShell}>
                  <div className={styles.editorHeader}>
                    <span className={styles.fileChip}>
                      <span>{challenge.file}</span>
                      <span className={styles.liveTag}>EDITABLE JS</span>
                    </span>
                    <span>{challenge.runtime}</span>
                  </div>

                  <VsCodeEditor
                    value={code}
                    onChange={handleCodeChange}
                    language="javascript"
                    filename={challenge.file}
                    ariaLabel={`Live editable JavaScript code for ${challenge.file}`}
                    minHeight={290}
                    showStatusBar={false}
                    onRunShortcut={() => executeBuffer()}
                  />
                </div>

                <div className={styles.consoleBar}>
                  <span
                    className={
                      running
                        ? styles.caseMuted
                        : runResult.ok
                          ? styles.casePass
                          : styles.caseFail
                    }
                  >
                    {running
                      ? "Executing live suite in browser sandbox..."
                      : runResult.compileError
                        ? "Execution halted — fix syntax or guard error"
                        : `${runResult.passedCount} / ${runResult.totalCount} assertions verified in ${runResult.totalMs} ms`}
                  </span>
                  <span className={styles.caseMuted}>Edit code directly · ⌘↵ to run</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
