"use client";
import { useEffect, useState } from "react";
import type { SampleView } from "@/lib/grading/core";
import s from "@/components/authoring/authoring.module.css";
export default function SampleRunner({
  attemptId,
  itemId,
  disabled,
  sampleCount,
  prepare,
}: {
  attemptId: string;
  itemId: string;
  disabled: boolean;
  sampleCount: number;
  prepare: () => Promise<number | null>;
}) {
  const [job, setJob] = useState<SampleView | null>(null),
    [jobId, setJobId] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    setJob(null);
    setJobId("");
    setError("");
  }, [itemId]);
  useEffect(() => {
    if (!jobId) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const r = await fetch(
            `/api/candidate/attempts/${attemptId}/samples/${jobId}`,
            { cache: "no-store", signal: AbortSignal.timeout(15000) },
          ),
          d = await r.json();
        if (!r.ok) throw Error(d.error ?? "Unable to read sample run.");
        if (active) {
          setJob(d);
          setError("");
          if (["QUEUED", "RUNNING"].includes(d.state))
            timer = setTimeout(poll, 1500);
        }
      } catch (e) {
        if (active) {
          setError((e as Error).message);
          timer = setTimeout(poll, 5000);
        }
      }
    }
    void poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [jobId, attemptId]);
  const passedCount = job?.cases.filter((test) => test.state === "PASSED").length ?? 0;
  async function run() {
    setBusy(true);
    setError("");
    try {
      const revision = await prepare();
      if (revision === null)
        throw Error(
          "Save could not be confirmed. Resolve unsaved changes before running.",
        );
      const r = await fetch(`/api/candidate/attempts/${attemptId}/samples`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ itemId, revision }),
          signal: AbortSignal.timeout(15000),
        }),
        d = await r.json();
      if (!r.ok) throw Error(d.error ?? "Run could not be queued.");
      if (d.closed)
        throw Error("The server deadline has passed. No new run was queued.");
      setJob(null);
      setJobId("");
      setTimeout(() => setJobId(d.jobId), 0);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={s.panel}>
      <h3>Test your code</h3>
      <p className={s.small}>
        Run the saved code against public sample cases. This does not award marks
        or reveal hidden-test results.
      </p>
      <button
        className={s.button}
        disabled={
          disabled ||
          sampleCount === 0 ||
          busy ||
          (!!job && ["QUEUED", "RUNNING"].includes(job.state))
        }
        onClick={() => void run()}
      >
        {busy ? "Saving and running…" : "Run code on public tests"}
      </button>
      {sampleCount === 0 ? (
        <p className={s.small}>No public sample cases are configured for this question.</p>
      ) : (
        <p className={s.small}>Up to 50 distinct saved-code runs per attempt.</p>
      )}
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      {jobId && !job && <p>Reading sample run…</p>}
      {job && (
        <div aria-live="polite">
          <p>
            Saved code revision {job.codeRevision} · {job.state}
          </p>
          {job.state === "COMPLETED" && (
            <p role="status" className={s.notice}>
              {passedCount} / {job.cases.length} public test cases passed
            </p>
          )}
          {job.message && <p>{job.message}</p>}
          {job.cases.map((c) => (
            <section key={c.position}>
              <h4>
                Sample {c.position}: {c.verdict ?? c.state}
              </h4>
              {c.actual !== null && (
                <>
                  <p>Actual output (up to 8,000 characters)</p>
                  <pre className={s.pre}>{c.actual || "(empty)"}</pre>
                </>
              )}
              {c.diagnostic && (
                <>
                  <p>Compiler/runtime diagnostic (truncated)</p>
                  <pre className={s.pre}>{c.diagnostic}</pre>
                </>
              )}
              <p className={s.small}>
                {c.time ?? "—"} s · {c.memory ?? "—"} KB
              </p>
            </section>
          ))}
        </div>
      )}
    </section>
  );
}
