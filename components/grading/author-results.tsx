"use client";
import { useCallback, useEffect, useState } from "react";
import { SCORING_NOTICE } from "@/lib/grading/core";
import {
  sortAttemptsByMarks,
  type ResultsSortOrder,
} from "@/lib/grading/sort-results";
import s from "@/components/authoring/authoring.module.css";
type Result = {
  title: string;
  version: number;
  policy: string;
  attempts: {
    id: string;
    name: string;
    email: string;
    state: string;
    gradeId: string | null;
    grading: string;
    total: string | null;
    maximum: string;
    questions: {
      position: number;
      title: string;
      earned: string | null;
      maximum: string;
      verdict: string | null;
      code: { revision: number; language: string; source: string } | null;
      cases: {
        position: number;
        state: string;
        verdict: string | null;
        weight: number;
        time: string | null;
        memory: number | null;
      }[];
    }[];
  }[];
};
export default function AuthorResults({ versionId }: { versionId: string }) {
  const [result, setResult] = useState<Result | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [sortOrder, setSortOrder] = useState<ResultsSortOrder>("desc");
  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/assessment-versions/${versionId}/results`, {
          cache: "no-store",
          signal: AbortSignal.timeout(15000),
        }),
        d = await r.json();
      if (!r.ok) throw Error(d.error ?? "Unable to read results.");
      setResult(d);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, [versionId]);
  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 10000);
    return () => clearInterval(timer);
  }, [load]);
  async function retry(jobId: string) {
    setBusy(true);
    try {
      const r = await fetch(`/api/assessment-versions/${versionId}/results`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jobId }),
          signal: AbortSignal.timeout(15000),
        }),
        d = await r.json();
      if (!r.ok) throw Error(d.error ?? "Unable to request retry.");
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const sortedAttempts = result
    ? sortAttemptsByMarks(result.attempts, sortOrder)
    : [];

  return (
    <>
      <p>{SCORING_NOTICE}</p>
      <p>
        Results belong to this exact published version. Completed grading is
        immutable. Service failures do not receive a zero score. Showing up to
        100 attempts; no AI scoring or cross-version ranking.
      </p>
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      <div className={s.toolbar}>
        <label className={s.resultsSort}>
          Sort by marks
          <select
            className={s.select}
            value={sortOrder}
            onChange={(event) =>
              setSortOrder(event.target.value === "asc" ? "asc" : "desc")
            }
          >
            <option value="desc">Highest to lowest</option>
            <option value="asc">Lowest to highest</option>
          </select>
        </label>
        <button
          type="button"
          className={`${s.button} ${s.secondary}`}
          onClick={() => void load()}
        >
          Refresh results
        </button>
      </div>
      {!result ? (
        <p>Loading results…</p>
      ) : (
        <>
          <h2>
            {result.title} · version {result.version}
          </h2>
          {result.attempts.length === 0 && <p>No candidate attempts yet.</p>}
          {sortedAttempts.map((a) => (
            <section className={s.panel} key={a.id}>
              <h3>{a.name}</h3>
              <p>{a.email}</p>
              <p>
                Attempt: {a.state} · Grading: {a.grading}
              </p>
              <p>
                {a.total === null
                  ? "No final score yet"
                  : `${a.total} / ${a.maximum} marks`}
              </p>
              {a.grading === "UNAVAILABLE" && a.gradeId && (
                <button
                  className={s.button}
                  disabled={busy}
                  onClick={() => void retry(a.gradeId!)}
                >
                  Retry unavailable grading
                </button>
              )}
              <details>
                <summary>Private answer and execution review</summary>
                {a.questions.map((q) => (
                  <section key={q.position}>
                    <h4>
                      {q.position}. {q.title}
                    </h4>
                    <p>
                      {q.earned ?? "Unscored"} / {q.maximum} ·{" "}
                      {q.verdict ?? "Pending"}
                    </p>
                    {q.code && (
                      <>
                        <p>
                          Final saved source revision {q.code.revision} ·{" "}
                          {q.code.language}
                        </p>
                        <pre className={s.pre}>{q.code.source}</pre>
                      </>
                    )}
                    {q.cases.map((c) => (
                      <p key={c.position}>
                        Hidden case {c.position} · weight {c.weight} ·{" "}
                        {c.verdict ?? c.state} · {c.time ?? "—"} s ·{" "}
                        {c.memory ?? "—"} KB
                      </p>
                    ))}
                  </section>
                ))}
              </details>
            </section>
          ))}
        </>
      )}
    </>
  );
}
