"use client";

import { useState } from "react";
import {
  sortLeaderboardRows,
  type LeaderboardSortOrder,
} from "@/lib/leaderboard/sort";
import styles from "./leaderboard.module.css";

type Override = {
  score: string;
  reason: string;
  changedAt: string;
  changedBy: string;
};

type StaticMetrics = {
  sourceLineCount: number;
  codeLineCount: number;
  functionCount: number;
  maximumFunctionLines: number;
  maximumControlNesting: number;
  repeatedStatementCount: number;
  singleCharacterIdentifierCount: number;
  parseErrorCount: number;
};

type StaticMetricReview = {
  question: number;
  language: "python" | "javascript";
  state: string;
  metrics: StaticMetrics | null;
};

type Row = {
  attemptId: string;
  candidateName: string;
  attemptState: string;
  gradeState: string | null;
  correctnessScore: number | null;
  runtimeScore: number | null;
  score: number | null;
  rank: number | null;
  tieGroup: number | null;
  overridden: boolean;
  runtimeAvailable: boolean;
  staticMetrics: StaticMetricReview[];
  latestOverride: Override | null;
};

type Leaderboard = {
  assessmentVersionId: string;
  title: string;
  rubric: {
    version: number;
    correctnessWeight: number;
    runtimeWeight: number;
  };
  provisional: boolean;
  evaluatedAttempts: number;
  totalAttempts: number;
  policy: {
    correctness: string;
    runtime: string;
    ties: string;
    incomplete: string;
  };
  rows: Row[];
};

function csvCell(value: string | number | null) {
  let text = value === null ? "" : String(value);
  if (/^[\s\u0000-\u001f]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export default function LeaderboardView({
  initial,
}: {
  initial: Leaderboard;
}) {
  const [data, setData] = useState(initial);
  const [correctnessWeight, setCorrectnessWeight] = useState(
    String(initial.rubric.correctnessWeight),
  );
  const [runtimeWeight, setRuntimeWeight] = useState(
    String(initial.rubric.runtimeWeight),
  );
  const [editingAttempt, setEditingAttempt] = useState<string | null>(null);
  const [overrideScore, setOverrideScore] = useState("");
  const [overrideReason, setOverrideReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [sortOrder, setSortOrder] = useState<LeaderboardSortOrder>("desc");
  const sortedRows = sortLeaderboardRows(data.rows, sortOrder);

  async function refresh() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        `/api/assessments/${data.assessmentVersionId}/leaderboard`,
        { cache: "no-store" },
      );
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not load leaderboard.");
      setData(result);
      setCorrectnessWeight(String(result.rubric.correctnessWeight));
      setRuntimeWeight(String(result.rubric.runtimeWeight));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load leaderboard.");
    } finally {
      setBusy(false);
    }
  }

  async function saveRubric(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(
        `/api/assessments/${data.assessmentVersionId}/leaderboard`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            correctnessWeight: Number(correctnessWeight),
            runtimeWeight: Number(runtimeWeight),
          }),
        },
      );
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not save scoring weights.");
      setData(result);
      setNotice(`Saved rubric version ${result.rubric.version}.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save scoring weights.");
    } finally {
      setBusy(false);
    }
  }

  async function saveOverride(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingAttempt) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(
        `/api/assessments/${data.assessmentVersionId}/leaderboard/entries/${editingAttempt}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            score: Number(overrideScore),
            reason: overrideReason,
          }),
        },
      );
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not save score override.");
      setData(result);
      setEditingAttempt(null);
      setOverrideReason("");
      setNotice("Score override saved and audit logged.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save score override.");
    } finally {
      setBusy(false);
    }
  }

  function exportCsv() {
    const header = [
      "Rank",
      "Candidate",
      "Correctness",
      "Runtime",
      "Final score",
      "Grade state",
      "Override",
    ];
    const rows = sortedRows.map((row) => [
      row.rank,
      row.candidateName,
      row.correctnessScore,
      row.runtimeScore,
      row.score,
      row.gradeState ?? "AWAITING_FINAL_GRADE",
      row.overridden ? "Yes" : "No",
    ]);
    const csv = [header, ...rows]
      .map((line) => line.map(csvCell).join(","))
      .join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "codebench-leaderboard.csv";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const tieCounts = new Map<number, number>();
  for (const row of data.rows) {
    if (row.tieGroup !== null)
      tieCounts.set(row.tieGroup, (tieCounts.get(row.tieGroup) ?? 0) + 1);
  }

  return (
    <div className={styles.wrap}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Deterministic Assessment Ranking</p>
          <h1>{data.title}</h1>
          <p>
            Rubric v{data.rubric.version}: {data.rubric.correctnessWeight}% correctness /{" "}
            {data.rubric.runtimeWeight}% runtime
          </p>
          <p>Static code metrics are advisory evidence only and never affect scores or ranks.</p>
        </div>
        <div className={styles.actions}>
          <label className={styles.sortControl}>
            Sort by marks
            <select
              value={sortOrder}
              onChange={(event) =>
                setSortOrder(
                  event.target.value === "asc" ? "asc" : "desc",
                )
              }
            >
              <option value="desc">Highest to lowest</option>
              <option value="asc">Lowest to highest</option>
            </select>
          </label>
          <button type="button" onClick={refresh} disabled={busy}>↻ Refresh</button>
          <button type="button" onClick={exportCsv} disabled={!data.rows.length}>⬇ Export CSV</button>
        </div>
      </header>

      <section
        className={`${styles.status} ${data.provisional ? styles.provisional : styles.complete}`}
        aria-live="polite"
      >
        <strong>{data.provisional ? "Provisional leaderboard" : "Final grades complete"}</strong>
        <span>
          {data.evaluatedAttempts} of {data.totalAttempts} attempts have a usable final score.
          {data.provisional ? ` ${data.policy.incomplete}` : ""}
        </span>
      </section>

      <form className={styles.rubric} onSubmit={saveRubric}>
        <div>
          <h2>Scoring rubric</h2>
          <p>Each update creates an immutable, versioned rubric and recalculates ranks.</p>
        </div>
        <label>
          Correctness %
          <input
            type="number"
            min="0"
            max="100"
            step="1"
            value={correctnessWeight}
            onChange={(event) => setCorrectnessWeight(event.target.value)}
            required
          />
        </label>
        <label>
          Runtime %
          <input
            type="number"
            min="0"
            max="100"
            step="1"
            value={runtimeWeight}
            onChange={(event) => setRuntimeWeight(event.target.value)}
            required
          />
        </label>
        <button type="submit" disabled={busy}>Save weights (must total 100)</button>
      </form>

      {error && <p className={styles.error} role="alert">{error}</p>}
      {notice && <p className={styles.notice} role="status">{notice}</p>}

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Rank</th>
              <th>Candidate</th>
              <th>Correctness</th>
              <th>Runtime</th>
              <th>Score</th>
              <th>Evaluation</th>
              <th>Static metrics</th>
              <th>Review</th>
            </tr>
          </thead>
          <tbody>
            {sortedRows.map((row) => (
              <tr key={row.attemptId}>
                <td className={styles.rankCell}>
                  {row.rank === null
                    ? "—"
                    : <>
                        {row.rank}
                        {row.tieGroup && tieCounts.get(row.tieGroup)! > 1 &&
                          <span className={styles.tieBadge}>tie</span>}
                      </>}
                </td>
                <td>{row.candidateName}</td>
                <td className={styles.scoreCell}>{row.correctnessScore === null ? "—" : `${row.correctnessScore.toFixed(2)}%`}</td>
                <td>
                  {row.runtimeScore === null
                    ? <span className={styles.scorePending}>Not available</span>
                    : `${row.runtimeScore.toFixed(2)}%`}
                </td>
                <td className={row.score === null ? styles.scorePending : styles.scoreCell}>
                  {row.score === null ? "Awaiting grade" : `${row.score.toFixed(2)}%`}
                </td>
                <td>{row.gradeState ?? "Awaiting final grade"}</td>
                <td>
                  {row.staticMetrics.length === 0 ? (
                    "No coding metrics"
                  ) : (
                    <ul className={styles.metricList}>
                      {row.staticMetrics.map((review) => (
                        <li key={review.question}>
                          <strong>
                            Question {review.question} · {review.language} · {review.state.toLowerCase()}
                          </strong>
                          {review.metrics ? (
                            <span>
                              {review.metrics.sourceLineCount} source lines /{" "}
                              {review.metrics.codeLineCount} code lines;{" "}
                              {review.metrics.functionCount} functions, longest{" "}
                              {review.metrics.maximumFunctionLines} lines; nesting{" "}
                              {review.metrics.maximumControlNesting}; repeated statements{" "}
                              {review.metrics.repeatedStatementCount}; single-character identifiers{" "}
                              {review.metrics.singleCharacterIdentifierCount}; parse errors{" "}
                              {review.metrics.parseErrorCount}
                            </span>
                          ) : (
                            <span>Metrics are pending or unavailable.</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </td>
                <td>
                  {row.gradeState === "COMPLETED" && row.score !== null && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingAttempt(editingAttempt === row.attemptId ? null : row.attemptId);
                        setOverrideScore(row.score!.toFixed(2));
                        setOverrideReason("");
                      }}
                    >
                      {row.overridden ? "Adjust override" : "Override score"}
                    </button>
                  )}
                  {row.latestOverride && (
                    <small className={styles.overrideMeta}>
                      {row.latestOverride.changedBy}: {row.latestOverride.reason}
                    </small>
                  )}
                  {editingAttempt === row.attemptId && (
                    <form className={styles.overrideForm} onSubmit={saveOverride}>
                      <label>
                        New score
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.01"
                          value={overrideScore}
                          onChange={(event) => setOverrideScore(event.target.value)}
                          required
                        />
                      </label>
                      <label>
                        Reason
                        <textarea
                          minLength={5}
                          maxLength={1000}
                          value={overrideReason}
                          onChange={(event) => setOverrideReason(event.target.value)}
                          required
                        />
                      </label>
                      <button type="submit" disabled={busy}>Save audited override</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
            {!data.rows.length && (
              <tr><td colSpan={8}>No candidate attempts yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <details className={styles.policy}>
        <summary>How these scores and ranks are calculated</summary>
        <ul>
          <li>{data.policy.correctness}</li>
          <li>{data.policy.runtime}</li>
          <li>{data.policy.ties}</li>
          <li>AI, code-quality inference, plagiarism signals, and unmeasured estimates do not affect these scores.</li>
          <li>A manual override replaces only the final aggregate score; correctness and runtime evidence stay unchanged.</li>
          <li>Manual score changes are auditable and apply to the current rubric version. A new rubric version requires new overrides.</li>
        </ul>
      </details>
    </div>
  );
}
