"use client";

import { useEffect, useState } from "react";
import type { Evaluation, Language, PublicProblem } from "@/lib/contracts";
import styles from "./interactive-sandbox.module.css";

type WorkspaceData = {
  problem: PublicProblem;
  drafts: Partial<Record<Language, string>>;
  executionReady: boolean;
};

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error ?? "The request could not be completed.");
  }
  return data as T;
}

export default function InteractiveSandbox() {
  const [workspace, setWorkspace] = useState<WorkspaceData | null>(null);
  const [loadError, setLoadError] = useState("");
  const [lang, setLang] = useState<Language>("python");
  const [code, setCode] = useState("");
  const [running, setRunning] = useState(false);
  const [activeView, setActiveView] = useState<"output" | "details">("output");
  const [result, setResult] = useState<Evaluation | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    request<WorkspaceData>("/api/workspace")
      .then((data) => {
        if (cancelled) return;
        setWorkspace(data);
        setCode(data.drafts.python ?? data.problem.starters.python);
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setLoadError(cause instanceof Error ? cause.message : "Unable to load the practice workspace.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (result?.state !== "pending") return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;

    const poll = async () => {
      try {
        const next = await request<Evaluation>(`/api/evaluations/${result.id}`);
        if (cancelled) return;
        setResult(next);
        setError("");
        if (next.state === "pending") timer = setTimeout(poll, 1500);
      } catch (cause: unknown) {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : "Unable to retrieve the run result.");
          timer = setTimeout(poll, 5000);
        }
      }
    };

    timer = setTimeout(poll, 1000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [result?.id, result?.state]);

  const changeLanguage = (next: Language) => {
    if (!workspace) return;
    setLang(next);
    setCode(workspace.drafts[next] ?? workspace.problem.starters[next]);
    setResult(null);
    setError("");
  };

  const runSamples = async () => {
    if (!workspace || !workspace.executionReady || running || !code.trim()) return;
    setRunning(true);
    setError("");
    setResult(null);
    try {
      const created = await request<Evaluation>("/api/evaluations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source: code, language: lang, mode: "run" }),
      });
      setActiveView("output");
      setResult(created);
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Unable to run sample cases.");
    } finally {
      setRunning(false);
    }
  };

  const pending = result?.state === "pending";
  const busy = running || pending;
  const executionStatus = !workspace
    ? "Loading execution status"
    : workspace.executionReady
      ? "Execution provider configured"
      : "Execution provider unavailable";

  return (
    <section className={styles.section} id="playground">
      <div className={styles.headingBlock}>
        <div className={styles.badgeWrap}>
          <span className={styles.badgePulse} />
          <span className={styles.badgeLabel}>PRACTICE SAMPLE RUN</span>
        </div>
        <h2 className={styles.title}>Try the CodeBench practice workspace</h2>
        <p className={styles.subtitle}>
          Edit the current practice starter and run its visible sample cases through the existing execution service. This demo does not submit hidden tests or produce an AI rubric.
        </p>
      </div>

      <div className={styles.playgroundCard}>
        <div className={styles.cardHeader}>
          <div className={styles.langTabs} aria-label="Programming language">
            <button
              type="button"
              className={`${styles.langBtn} ${lang === "python" ? styles.langActive : ""}`}
              onClick={() => changeLanguage("python")}
              aria-pressed={lang === "python"}
            >
              Python
            </button>
            <button
              type="button"
              className={`${styles.langBtn} ${lang === "javascript" ? styles.langActive : ""}`}
              onClick={() => changeLanguage("javascript")}
              aria-pressed={lang === "javascript"}
            >
              JavaScript
            </button>
          </div>

          <div className={styles.engineBadge} role="status">
            <span className={styles.engineDot} />
            <span>{executionStatus}</span>
          </div>

          <div className={styles.headerActions}>
            <button
              type="button"
              className={styles.runButton}
              onClick={runSamples}
              disabled={!workspace?.executionReady || busy || !code.trim()}
            >
              {busy ? (
                <>
                  <span className={styles.spinner} /> Running sample cases…
                </>
              ) : (
                <>▶ Run sample cases</>
              )}
            </button>
          </div>
        </div>

        {workspace && (
          <div className={styles.problemStrip}>
            <strong>{workspace.problem.title}</strong>
            <span>{workspace.problem.difficulty} · {workspace.problem.topic}</span>
          </div>
        )}

        {!workspace && (
          <p className={styles.workspaceStatus} role={loadError ? "alert" : "status"}>
            {loadError || "Loading the practice problem and starter code…"}
          </p>
        )}

        {workspace && !workspace.executionReady && (
          <p className={styles.workspaceStatus}>
            Code execution is not configured for this server. You can edit the sample, or open the full Practice IDE to see the same service status.
          </p>
        )}

        <div className={styles.editorGrid}>
          <div className={styles.editorColumn}>
            <label className={styles.columnLabel} htmlFor="landing-code">
              <span>EDIT STARTER CODE</span>
              <small>Sample cases only</small>
            </label>
            <textarea
              id="landing-code"
              className={styles.codeArea}
              value={code}
              onChange={(event) => setCode(event.target.value)}
              spellCheck={false}
              rows={12}
              disabled={!workspace}
              aria-label={`${lang} solution code`}
            />
          </div>

          <div className={styles.resultsColumn}>
            <div className={styles.resultsTabs} role="tablist" aria-label="Sample run results">
              <button
                type="button"
                role="tab"
                aria-selected={activeView === "output"}
                className={`${styles.resTab} ${activeView === "output" ? styles.resTabActive : ""}`}
                onClick={() => setActiveView("output")}
              >
                Sample output
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeView === "details"}
                className={`${styles.resTab} ${activeView === "details" ? styles.resTabActive : ""}`}
                onClick={() => setActiveView("details")}
              >
                Run details
              </button>
            </div>

            <div className={styles.resultsContent}>
              {error && <p className={styles.runError} role="alert">{error}</p>}
              {busy && (
                <div className={styles.emptyState} role="status">
                  <span className={styles.largeSpinner} />
                  <p>Waiting for the configured execution service…</p>
                </div>
              )}
              {!result && !busy && !error && (
                <div className={styles.emptyState}>
                  <div className={styles.emptyIcon}>⚡</div>
                  <p>Run the visible sample cases to see actual execution results here.</p>
                </div>
              )}
              {result && !busy && activeView === "output" && (
                <div className={styles.executionResult} aria-live="polite">
                  <div className={styles.verdictBar}>
                    <span className={result.verdict === "Accepted" ? styles.verdictPass : styles.verdictOther}>
                      {result.verdict}
                    </span>
                    <span className={styles.resultCount}>
                      {result.state === "completed" ? `${result.passed} / ${result.total} samples passed` : result.state}
                    </span>
                  </div>
                  {result.cases.map((testCase) => (
                    <div className={styles.caseResult} key={testCase.index}>
                      <div className={styles.caseHeading}>
                        <strong>{testCase.label}</strong>
                        <span className={testCase.passed ? undefined : styles.caseFailed}>{testCase.verdict}</span>
                      </div>
                      {testCase.input !== undefined && (
                        <pre className={styles.termOutput}>
                          Input: {testCase.input}
                          {"\n"}Expected: {testCase.expected ?? ""}
                          {"\n"}Actual: {testCase.actual || "(no output)"}
                        </pre>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {result && !busy && activeView === "details" && (
                <dl className={styles.runDetails}>
                  <div><dt>Status</dt><dd>{result.verdict}</dd></div>
                  <div><dt>Language</dt><dd>{result.language}</dd></div>
                  <div><dt>Run type</dt><dd>Visible sample cases</dd></div>
                  <div><dt>Started</dt><dd>{new Date(result.createdAt).toLocaleString()}</dd></div>
                  <p>Results come from the configured execution service. No score or AI rubric is generated by this preview.</p>
                </dl>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
