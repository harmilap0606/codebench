"use client";

import { useEffect, useState, type ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import styles from "./code-demo.module.css";

const CODE = [
  "class Solution:",
  "    def pairSum(self, nums, target):",
  "        seen = {}",
  "        for i, n in enumerate(nums):",
  "            if target - n in seen:",
  "                return [seen[target - n], i]",
  "            seen[n] = i",
].join("\n");

const CASES = ["Case 1", "Case 2", "Case 3"];
const GUTTER_LINES = 9;

function highlight(line: string): ReactNode[] {
  return line
    .split(/(\b(?:class|def|for|in|if|return)\b|\b(?:pairSum|enumerate|Solution)\b|\bself\b|\b\d+\b)/)
    .map((part, i) => {
      if (/^(class|def|for|in|if|return)$/.test(part)) return <span key={i} className={styles.kw}>{part}</span>;
      if (/^(pairSum|enumerate|Solution)$/.test(part)) return <span key={i} className={styles.fn}>{part}</span>;
      if (part === "self" || /^\d+$/.test(part)) return <span key={i} className={styles.num}>{part}</span>;
      return part;
    });
}

type Phase = "typing" | "running" | "done";

/**
 * Illustrated laptop showing a coding-problem page in the familiar split layout: problem on the left,
 * editor on the right with a Testcase / Test Result console underneath, and Run / Submit in the top bar.
 * The code types itself, Run is pressed, the cases tick green, then it loops. Illustration only, and it says so.
 */
export default function CodeDemo() {
  const reduce = useReducedMotion();
  const [typed, setTyped] = useState(0);
  const [passed, setPassed] = useState(0);
  const [phase, setPhase] = useState<Phase>("typing");

  useEffect(() => {
    if (reduce) { setTyped(CODE.length); setPassed(CASES.length); setPhase("done"); return; }
    let t: ReturnType<typeof setTimeout>;
    let cancelled = false;

    const run = () => {
      if (cancelled) return;
      setTyped(0); setPassed(0); setPhase("typing");
      let i = 0;
      const type = () => {
        if (cancelled) return;
        i = Math.min(i + 2, CODE.length);
        setTyped(i);
        if (i < CODE.length) { t = setTimeout(type, 30); return; }
        t = setTimeout(() => {
          if (cancelled) return;
          setPhase("running");
          let k = 0;
          const tick = () => {
            if (cancelled) return;
            k += 1; setPassed(k);
            if (k < CASES.length) { t = setTimeout(tick, 650); return; }
            setPhase("done");
            t = setTimeout(run, 3800);
          };
          t = setTimeout(tick, 800);
        }, 700);
      };
      t = setTimeout(type, 600);
    };
    run();
    return () => { cancelled = true; clearTimeout(t); };
  }, [reduce]);

  const lines = CODE.slice(0, typed).split("\n");
  const cur = lines.length - 1;
  const showResult = phase !== "typing";

  return (
    <div className={styles.laptop} aria-hidden="true">
      <div className={styles.lid}>
        <span className={styles.cam} />
        <div className={styles.screen}>
          <div className={styles.nav}>
            <span className={styles.navL}><b>‹/›</b> Problem List</span>
            <span className={styles.navC}>
              <span className={styles.run} data-busy={phase === "running"}>▶ {phase === "running" ? "Running" : "Run"}</span>
              <span className={styles.submit}>Submit</span>
            </span>
            <span className={styles.tag}>Sample preview</span>
          </div>

          <div className={styles.body}>
            <section className={styles.panel}>
              <div className={styles.tabs}><span data-active="true">Description</span><span>Editorial</span><span>Submissions</span></div>
              <div className={styles.problem}>
                <h4>1. Pair With Target Sum</h4>
                <div className={styles.chips}><span className={styles.easy}>Easy</span><span className={styles.topic}>Array</span><span className={styles.topic}>Hash Table</span></div>
                <p>Given a list of integers and a target, return the positions of the two numbers that add up to the target.</p>
                <p>Each input has exactly one answer, and you may not use the same element twice.</p>
                <p className={styles.exTitle}>Example 1</p>
                <div className={styles.example}>
                  <span><b>Input:</b> nums = [2, 7, 11, 15], target = 9</span>
                  <span><b>Output:</b> [0, 1]</span>
                </div>
              </div>
            </section>

            <div className={styles.right}>
              <section className={styles.panel}>
                <div className={styles.edBar}>
                  <span className={styles.code}><i>‹/›</i> Code</span>
                  <span className={styles.lang}>Python3 ▾</span>
                </div>
                <div className={styles.codeArea}>
                  <div className={styles.gutter}>
                    {Array.from({ length: GUTTER_LINES }, (_, i) => <span key={i} data-cur={i === cur}>{i + 1}</span>)}
                  </div>
                  <pre className={styles.src}>
                    {lines.map((l, i) => (
                      <div key={i} className={styles.line} data-cur={i === cur}>
                        {highlight(l)}{i === cur && <span className={styles.caret} />}
                      </div>
                    ))}
                  </pre>
                </div>
              </section>

              <section className={styles.panel}>
                <div className={styles.tabs}>
                  <span data-active={!showResult}>Testcase</span>
                  <span data-active={showResult}>Test Result</span>
                </div>
                <div className={styles.consoleBody}>
                  {showResult && (
                    <p className={styles.verdict} data-done={phase === "done"}>{phase === "done" ? "Accepted" : "Running…"}</p>
                  )}
                  <div className={styles.cases}>
                    {CASES.map((c, i) => (
                      <span key={c} className={styles.case} data-active={showResult ? i < passed : i === 0}>
                        <i data-ok={showResult && i < passed} />{c}
                      </span>
                    ))}
                  </div>
                  {!showResult && (
                    <div className={styles.inputs}>
                      <span>nums =</span><code>[2, 7, 11, 15]</code>
                      <span>target =</span><code>9</code>
                    </div>
                  )}
                  <p className={styles.note}>Illustration only. Not a real run.</p>
                </div>
              </section>
            </div>
          </div>
        </div>
      </div>
      <div className={styles.hinge} />
      <div className={styles.base}><span className={styles.notch} /></div>
      <div className={styles.shadow} />
    </div>
  );
}
