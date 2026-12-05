"use client";
import { useEffect, useState } from "react";
import { SCORING_NOTICE, type GradeView } from "@/lib/grading/core";
import s from "./candidate-result.module.css";

export default function CandidateResult({ attemptId }: { attemptId: string }) {
  const [result, setResult] = useState<GradeView | null>(null),
    [error, setError] = useState(""),
    [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const r = await fetch(`/api/candidate/attempts/${attemptId}/result`, {
            cache: "no-store",
            signal: AbortSignal.timeout(15000),
          }),
          d = await r.json();
        if (!r.ok) throw Error(d.error ?? "Unable to read grading status.");
        if (active) {
          setResult(d);
          setError("");
          timer = setTimeout(load, 10000);
        }
      } catch (e) {
        if (active) {
          setError((e as Error).message);
          timer = setTimeout(load, 10000);
        }
      }
    }
    void load();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [attemptId, refresh]);

  const state = result?.state ?? "Loading…";
  return (
    <section className={s.panel}>
      <div className={s.head}>
        <h2 className={s.title}>Assessment result</h2>
        <span
          className={`${s.statusChip} ${state === "COMPLETED" ? s.statusDone : ""}`}
        >
          {state}
        </span>
      </div>

      <details className={s.rules}>
        <summary>How marks are calculated</summary>
        <p>{SCORING_NOTICE}</p>
      </details>

      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}

      {result?.message && <p className={s.message}>{result.message}</p>}

      {result?.visible && result.state === "COMPLETED" && (
        <>
          <div className={s.scoreCard}>
            <div className={s.scoreValue}>
              {result.total ?? "—"} <span>/ {result.maximum ?? "—"}</span>
            </div>
            <div className={s.scoreLabel}>marks scored</div>
          </div>
          {result.questions && result.questions.length > 0 && (
            <ul className={s.questions}>
              {result.questions.map((q) => (
                <li key={q.itemId} className={s.question}>
                  <span className={s.qName}>
                    {q.position}. {q.title}
                  </span>
                  <span className={s.qMarks}>
                    {q.earned ?? "—"} / {q.marks}
                  </span>
                  <span
                    className={`${s.verdict} ${
                      /pass|correct/i.test(q.verdict ?? "") ? s.verdictGood : ""
                    }`}
                  >
                    {q.verdict ?? "—"}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {result.projects && result.projects.length > 0 && (
            <ul className={s.questions}>
              {result.projects.map((project) => (
                <li key={project.itemId} className={s.question}>
                  <span className={s.qName}>
                    {project.position}. {project.title}
                  </span>
                  <span className={s.qMarks}>
                    {project.earned ?? "—"} / {project.marks}
                  </span>
                  <span
                    className={`${s.verdict} ${
                      /accepted|matched/i.test(project.verdict ?? "")
                        ? s.verdictGood
                        : ""
                    }`}
                  >
                    {project.verdict ?? "—"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <p className={s.fine}>
        Only the final server-saved answers are graded. No answer keys, private
        reference solutions or hidden-test contents are included here.
      </p>
      <button className={s.refresh} onClick={() => setRefresh((x) => x + 1)}>
        Refresh grading status
      </button>
    </section>
  );
}
