"use client";
import { useEffect, useState } from "react";
import { SCORING_NOTICE, type GradeView } from "@/lib/grading/core";
import s from "@/components/authoring/authoring.module.css";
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
  return (
    <section className={s.panel}>
      <h2>Assessment result</h2>
      <p>{SCORING_NOTICE}</p>
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      <p>
        Grading: <strong>{result?.state ?? "Loading…"}</strong>
      </p>
      {result?.message && <p>{result.message}</p>}
      {result?.visible && result.state === "COMPLETED" && (
        <>
          <h3>
            {result.total} / {result.maximum} marks
          </h3>
          {result.questions?.map((q) => (
            <p key={q.itemId}>
              {q.position}. {q.title}: {q.earned} / {q.marks} · {q.verdict}
            </p>
          ))}
        </>
      )}
      <p className={s.small}>
        Only the final server-saved answers are graded. No answer keys, private
        reference solutions or hidden-test contents are included here.
      </p>
      <button
        className={`${s.button} ${s.secondary}`}
        onClick={() => setRefresh((x) => x + 1)}
      >
        Refresh grading status
      </button>
    </section>
  );
}
