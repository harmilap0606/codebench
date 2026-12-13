"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { motion, useInView, useReducedMotion } from "framer-motion";
import {
  RACE_WORKLOADS,
  computeRaceSnapshots,
  type LaneSnapshot,
} from "@/lib/ui/benchmark-race";
import { playSynth } from "@/lib/ui/synth-sfx";
import styles from "./sandbox-race.module.css";

const VISUAL_RACE_MS = 1750;

export default function SandboxRace() {
  const reduce = useReducedMotion();
  const sectionRef = useRef<HTMLElement | null>(null);
  const inView = useInView(sectionRef, { once: true, amount: 0.3 });

  const [workloadIdx, setWorkloadIdx] = useState(0);
  const [injectFault, setInjectFault] = useState(false);
  const [racing, setRacing] = useState(false);
  const [snapshots, setSnapshots] = useState<LaneSnapshot[]>(() =>
    computeRaceSnapshots(RACE_WORKLOADS[0], VISUAL_RACE_MS + 100, false, VISUAL_RACE_MS),
  );

  const rafRef = useRef(0);
  const autoRanRef = useRef(false);

  const workload = RACE_WORKLOADS[workloadIdx];

  const startRace = useCallback(
    (targetIdx: number, withFault: boolean, silent = false) => {
      window.cancelAnimationFrame(rafRef.current);
      const target = RACE_WORKLOADS[targetIdx];

      if (reduce) {
        setSnapshots(computeRaceSnapshots(target, VISUAL_RACE_MS + 100, withFault, VISUAL_RACE_MS));
        setRacing(false);
        return;
      }

      if (!silent) playSynth("run");
      setRacing(true);
      const t0 = performance.now();

      const tick = (now: number) => {
        const elapsed = now - t0;
        const next = computeRaceSnapshots(target, elapsed, withFault, VISUAL_RACE_MS);
        setSnapshots(next);

        if (elapsed < VISUAL_RACE_MS + 80) {
          rafRef.current = window.requestAnimationFrame(tick);
        } else {
          setRacing(false);
          if (!silent) {
            playSynth(withFault ? "fail" : "pass");
          }
        }
      };

      rafRef.current = window.requestAnimationFrame(tick);
    },
    [reduce],
  );

  useEffect(() => {
    if (inView && !autoRanRef.current) {
      autoRanRef.current = true;
      startRace(workloadIdx, injectFault, true);
    }
  }, [inView, injectFault, startRace, workloadIdx]);

  useEffect(() => {
    return () => window.cancelAnimationFrame(rafRef.current);
  }, []);

  function handleSelectWorkload(idx: number) {
    setWorkloadIdx(idx);
    startRace(idx, injectFault);
  }

  function handleToggleFault() {
    const nextFault = !injectFault;
    setInjectFault(nextFault);
    startRace(workloadIdx, nextFault);
  }

  return (
    <section ref={sectionRef} className={styles.section} id="benchmark-race">
      <div className={styles.inner}>
        <div className={styles.topRow}>
          <div className={styles.headCopy}>
            <p className={styles.kicker}>ISOLATED EXECUTION ENGINE</p>
            <h2 className={styles.title}>WATCH 6 SANDBOXES RACE DETERMINISTICALLY</h2>
            <p className={styles.sub}>
              Every submission executes in its own seccomp-jailed container with strict memory caps. Inject a memory fault to watch one container terminate while all sibling runs finish untouched.
            </p>
          </div>

          <div className={styles.controls}>
            <button
              type="button"
              className={`${styles.faultBtn} ${injectFault ? styles.faultBtnActive : ""}`}
              aria-pressed={injectFault}
              onClick={handleToggleFault}
            >
              {injectFault ? "Fault active · Clear OOM" : "Inject OOM fault"}
            </button>
            <button
              type="button"
              className={styles.raceBtn}
              onClick={() => startRace(workloadIdx, injectFault)}
            >
              {racing ? "Racing..." : "Run benchmark race"}
            </button>
          </div>
        </div>

        <div className={styles.board}>
          <div className={styles.boardBar}>
            <div className={styles.workloadTabs} role="tablist" aria-label="Benchmark workloads">
              {RACE_WORKLOADS.map((w, idx) => {
                const active = idx === workloadIdx;
                return (
                  <button
                    key={w.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className={`${styles.workloadTab} ${active ? styles.workloadTabActive : ""}`}
                    onClick={() => handleSelectWorkload(idx)}
                  >
                    {active && (
                      <motion.span
                        layoutId="race-workload-fill"
                        className={styles.tabFill}
                        transition={{ type: "spring", stiffness: 520, damping: 38 }}
                      />
                    )}
                    <span className={styles.tabLabel}>{w.label}</span>
                  </button>
                );
              })}
            </div>
            <span className={styles.specText}>{workload.spec}</span>
          </div>

          <div className={styles.lanes}>
            {workload.lanes.map((lane, idx) => {
              const snap = snapshots[idx] ?? {
                id: lane.id,
                progress: 1,
                elapsedMs: lane.targetMs,
                status: "PASS" as const,
              };
              const isOom = snap.status === "OOM_ISOLATED";
              const isPass = snap.status === "PASS";
              const isRunning = snap.status === "RUNNING";

              return (
                <div
                  key={lane.id}
                  className={`${styles.laneRow} ${isOom ? styles.laneRowFault : ""}`}
                >
                  <div className={styles.laneMeta}>
                    <span className={styles.rankNum}>0{idx + 1}</span>
                    <div className={styles.runtimeBox}>
                      <span className={styles.runtimeName}>
                        {lane.runtime} <span className={styles.runtimeVer}>{lane.version}</span>
                      </span>
                      <span className={styles.runtimeSub}>
                        {lane.isolation} · {isOom ? "128.0 MB CAP" : `${lane.memoryMb} MB`}
                      </span>
                    </div>
                  </div>

                  <div className={styles.trackWrap}>
                    <div className={styles.trackBg} aria-hidden="true">
                      <div
                        className={`${styles.trackFill} ${isOom ? styles.trackFillFault : ""} ${isPass ? styles.trackFillPass : ""}`}
                        style={{ width: `${Math.round(snap.progress * 100)}%` }}
                      >
                        {isRunning && <span className={styles.headCursor} />}
                      </div>
                    </div>
                  </div>

                  <div className={styles.laneOutcome}>
                    <span className={styles.msReadout}>
                      {snap.elapsedMs.toFixed(1).padStart(4, "0")} ms
                    </span>
                    <span
                      className={
                        isOom
                          ? styles.badgeFault
                          : isPass
                            ? styles.badgePass
                            : styles.badgeRun
                      }
                    >
                      {isOom ? "SIGKILL · OOM" : isPass ? `${lane.tests} PASS` : "EXECUTING"}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className={styles.boardFoot}>
            <span>
              {injectFault
                ? `Isolation verified: ${workload.faultLaneId.toUpperCase()} sandbox terminated at 128 MB cap · 5 sibling sandboxes passed cleanly`
                : "6 / 6 isolated containers verified · deterministic output hashes matched"}
            </span>
            <span>Zero shared memory · No network egress</span>
          </div>
        </div>
      </div>
    </section>
  );
}
