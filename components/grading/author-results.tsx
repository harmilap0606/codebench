"use client";
import { useCallback, useEffect, useState } from "react";
import { SCORING_NOTICE } from "@/lib/grading/core";
import { sortAttemptsByMarks, type ResultsSortOrder } from "@/lib/grading/sort-results";
import ProjectSubmissionReview from "./project-submission-review";
import ProctorSummary from "./proctor-summary";
import CodePlayback from "./code-playback";
import s from "./author-results.module.css";

type Result = {
  title: string;
  version: number;
  resultVisibility: "RECRUITER_ONLY" | "AFTER_SUBMISSION" | "AFTER_CLOSE";
  closesAt: string | null;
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
      itemId: string;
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
    projects: {
      itemId: string;
      position: number;
      title: string;
      revision: number;
      savedAt: string;
      files: string[];
    }[];
    projectScores: {
      itemId: string;
      position: number;
      title: string;
      maximum: string;
      earned: string | null;
      verdict: string | null;
      grading: string;
    }[];
    integrity: { consentAt: string; noticeVersion: string | null; mode: string; cameraOptOut: boolean; summary: { counts: Record<string, number>; awayMs: number; outOfFullscreenMs: number; offlineMs: number; pastedChars: number }; risk: { level: "LOW" | "MEDIUM" | "HIGH"; score: number; reasons: string[] }; snapshotCount: number } | null;
  }[];
};

export default function AuthorResults({ versionId }: { versionId: string }) {
  const [result, setResult] = useState<Result | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [visibilityDraft, setVisibilityDraft] = useState<Result["resultVisibility"] | null>(null),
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

  async function saveVisibility() {
    if (!result || !visibilityDraft) return;
    setBusy(true);
    try {
      const r = await fetch(`/api/assessment-versions/${versionId}/results`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ resultVisibility: visibilityDraft }),
          signal: AbortSignal.timeout(15000),
        }),
        d = await r.json();
      if (!r.ok) throw Error(d.error ?? "Unable to update candidate result visibility.");
      setVisibilityDraft(null);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const sortedAttempts = result ? sortAttemptsByMarks(result.attempts, sortOrder) : [];

  return (
    <div className={s.wrap}>
      {/* ── Page header ── */}
      <div className={s.pageHead}>
        <div>
          <p className={s.eyebrow}>Assessment results</p>
          <h1 className={s.pageTitle}>
            {result ? `${result.title} · v${result.version}` : "Loading…"}
          </h1>
          <p className={s.pageSub}>
            Results belong to this exact published version. Completed grading is immutable. Auto-refreshes every 10 s.
          </p>
          <p className={s.pageSub}>Visibility changes apply to every candidate on this published version.</p>
        </div>

        {/* Toolbar */}
        <div className={s.toolbar}>
          <label className={s.sortLabel}>
            Sort by marks
            <select className={s.select} value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value === "asc" ? "asc" : "desc")}>
              <option value="desc">Highest first</option>
              <option value="asc">Lowest first</option>
            </select>
          </label>
          <label className={s.sortLabel}>
            Candidate score visibility
            <select className={s.select}
              value={visibilityDraft ?? result?.resultVisibility ?? "RECRUITER_ONLY"}
              onChange={(e) => setVisibilityDraft(e.target.value as Result["resultVisibility"])}>
              <option value="RECRUITER_ONLY">Recruiter only</option>
              <option value="AFTER_SUBMISSION">After grading completes</option>
              <option value="AFTER_CLOSE" disabled={!result?.closesAt}>After assessment closes</option>
            </select>
          </label>
          <button type="button" className={s.refreshBtn} onClick={() => void saveVisibility()}
            disabled={busy || !result || !visibilityDraft || visibilityDraft === result.resultVisibility}>
            Save visibility
          </button>
          <button type="button" className={s.refreshBtn} onClick={() => void load()} disabled={busy}>
            ↻ Refresh
          </button>
        </div>
      </div>

      {/* ── Scoring notice ── */}
      <div className={s.notice}>{SCORING_NOTICE}</div>

      {/* ── Error ── */}
      {error && <p role="alert" className={s.error}>{error}</p>}

      {/* ── Loading ── */}
      {!result && !error && (
        <div className={s.loading}>
          <span className={s.loadingDot} />
          Loading results…
        </div>
      )}

      {/* ── Results ── */}
      {result && (
        <>
          {result.attempts.length === 0 ? (
            <div className={s.empty}>
              <span className={s.emptyIcon}>📭</span>
              <h2 className={s.emptyTitle}>No candidate attempts yet</h2>
              <p className={s.emptySub}>Results will appear here once candidates submit.</p>
            </div>
          ) : (
            sortedAttempts.map((a) => {
              const gradingOk = a.grading === "COMPLETED";
              const gradingPending = a.grading === "PENDING" || a.grading === "RUNNING";

              return (
                <div className={s.card} key={a.id}>
                  {/* ── Card header ── */}
                  <div className={s.cardHead}>
                    <div>
                      <h2 className={s.candidateName}>{a.name}</h2>
                      <span className={s.candidateEmail}>{a.email}</span>
                    </div>
                    <div className={s.cardHeadRight}>
                      <div className={s.pills}>
                        <span className={`${s.pill} ${gradingOk ? s.pillGreen : gradingPending ? s.pillAmber : ""}`}>
                          <span className={s.pillDot} />
                          Attempt: {a.state}
                        </span>
                        <span className={`${s.pill} ${gradingOk ? s.pillGreen : gradingPending ? s.pillAmber : ""}`}>
                          <span className={s.pillDot} />
                          Grading: {a.grading}
                        </span>
                      </div>
                      <div className={a.total !== null ? s.scoreChip : `${s.scoreChip} ${s.scoreChipPending}`}>
                        {a.total !== null ? `${a.total} / ${a.maximum}` : "Pending score"}
                      </div>
                    </div>
                  </div>

                  {a.integrity && <ProctorSummary versionId={versionId} attemptId={a.id} integrity={a.integrity} codeLength={a.questions.reduce((sum, q) => sum + (q.code?.source.length ?? 0), 0) || null} questions={a.questions.map(q => ({ itemId: q.itemId, title: q.title }))} />}

                  {/* ── Retry button ── */}
                  {a.grading === "UNAVAILABLE" && a.gradeId && (
                    <button className={s.retryBtn} disabled={busy}
                      onClick={() => void retry(a.gradeId!)}>
                      Retry unavailable grading
                    </button>
                  )}

                  {/* ── Question details (collapsed by default) ── */}
                  <details className={s.detailsToggle}>
                    <summary>Private answer and execution review</summary>
                    {a.questions.map((q) => (
                      <div className={s.questionBlock} key={q.position}>
                        <h3 className={s.questionTitle}>{q.position}. {q.title}</h3>
                        <p className={s.questionScore}>
                          {q.earned ?? "Unscored"} / {q.maximum} · {q.verdict ?? "Pending"}
                        </p>
                        {q.code && (
                          <>
                            <p className={s.codeMeta}>
                              Saved source · revision {q.code.revision} · {q.code.language}
                            </p>
                            <pre className={s.pre}>{q.code.source}</pre>
                            <CodePlayback versionId={versionId} attemptId={a.id} itemId={q.itemId} />
                          </>
                        )}
                        {q.cases.map((c) => (
                          <p className={s.caseRow} key={c.position}>
                            Hidden case {c.position} · weight {c.weight} · {c.verdict ?? c.state} · {c.time ?? "—"} s · {c.memory ?? "—"} KB
                          </p>
                        ))}
                      </div>
                    ))}
                    {a.projects.map((project) => (
                      <ProjectSubmissionReview
                        key={project.itemId}
                        versionId={versionId}
                        attemptId={a.id}
                        project={project}
                      />
                    ))}
                    {a.projectScores.map((project) => (
                      <div className={s.questionBlock} key={`score-${project.itemId}`}>
                        <h3 className={s.questionTitle}>{project.position}. {project.title} · Project score</h3>
                        <p className={s.questionScore}>
                          {project.earned ?? "Unscored"} / {project.maximum} · {project.verdict ?? project.grading}
                        </p>
                      </div>
                    ))}
                  </details>
                </div>
              );
            })
          )}

          <div className={s.policy}>
            Service failures do not receive a zero score. Showing up to 100 attempts; no AI scoring or cross-version ranking.
          </div>
        </>
      )}
    </div>
  );
}
