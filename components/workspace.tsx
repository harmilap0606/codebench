"use client";
import { useEffect, useRef, useState } from "react";
import Editor, { loader } from "@monaco-editor/react";
import { BrandMark } from "@/components/landing-v2/logo";
import type { Evaluation, Language, PublicProblem } from "@/lib/contracts";
loader.config({ paths: { vs: "/monaco/vs" } });
type Data = { problem: PublicProblem; history: Evaluation[]; drafts: Partial<Record<Language,string>>; executionReady: boolean };
async function json<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options); if (response.status === 401) { window.location.assign("/login"); throw new Error("Please sign in to practice."); } const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "Request failed."); return data;
}
const options = (body: unknown, method = "POST") => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
export default function Workspace() {
  const [data, setData] = useState<Data | null>(null); const [loadError, setLoadError] = useState("");
  const [language, setLanguage] = useState<Language>("python"); const [source, setSource] = useState("");
  const [tab, setTab] = useState<"problem"|"history">("problem"); const [save, setSave] = useState("Saved to your account");
  const [dirty, setDirty] = useState(false); const [error, setError] = useState("");
  const [busy, setBusy] = useState(false); const [result, setResult] = useState<Evaluation | null>(null);
  const [dark, setDark] = useState(false); const saveChain = useRef(Promise.resolve()); const version = useRef(0);
  useEffect(() => { json<Data>("/api/workspace").then(d => { setData(d); setSource(d.drafts.python ?? d.problem.starters.python); const pending = d.history.find(h => h.state === "pending"); if (pending) setResult(pending); }).catch(e => setLoadError(e.message));
    const media = matchMedia("(prefers-color-scheme: dark)"); const update = () => setDark(media.matches); update(); media.addEventListener("change", update); return () => media.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (!data || !dirty) return;
    const revision = version.current; const timer = setTimeout(() => {
      // Serialize writes in this tab; cross-tab revision control is a later milestone.
      saveChain.current = saveChain.current.then(async () => {
        try { await json("/api/draft", options({ language, source }, "PUT")); if (version.current === revision) { setSave("Saved to your account"); setDirty(false); } }
        catch { setSave("Not saved · check connection"); }
      });
    }, 700); return () => clearTimeout(timer);
  }, [source, language, dirty, data]);
  useEffect(() => {
    if (!result || result.state !== "pending") return;
    let cancelled = false; let timer: ReturnType<typeof setTimeout>;
    const poll = async () => { try {
      const next = await json<Evaluation>(`/api/evaluations/${result.id}`);
      if (cancelled) return; setResult(next);
      setData(old => old ? { ...old, history: [next, ...old.history.filter(h => h.id !== next.id)] } : old);
      setError("");
      if (next.state === "pending") timer = setTimeout(poll, 1500);
    } catch(e) { if (!cancelled) { setError((e as Error).message + " Retrying status in 5 seconds."); timer = setTimeout(poll, 5000); } } };
    timer = setTimeout(poll, 1000); return () => { cancelled = true; clearTimeout(timer); };
  }, [result?.id, result?.state]);
  const change = (value: string) => { version.current++; setSource(value); setDirty(true); setSave("Unsaved changes"); setData(old => old ? { ...old, drafts: { ...old.drafts, [language]: value } } : old); };
  async function execute(mode: "run" | "submit") {
    setError(""); setBusy(true);
    try { const created = await json<Evaluation>("/api/evaluations", options({ source, language, mode })); setResult(created); setData(old => old ? { ...old, history: [created, ...old.history] } : old); }
    catch(e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  if (!data) return <main className="loading"><b>CodeBench</b><h1>{loadError ? "Workspace unavailable" : "Opening your workspace…"}</h1><p>{loadError || "Loading the problem and your saved work."}</p>{loadError && <button onClick={() => location.reload()}>Try again</button>}</main>;
  const problem = data.problem; const running = busy || result?.state === "pending";
  return <>
    <header className="topbar"><a className="brand" href="/" aria-label="CodeBench home"><BrandMark size={26} animate={false} />CodeBench</a><span className="breadcrumb">Practice <span>/</span> Coding workspace</span></header>
    <main className="shell">
      <section className="intro"><div><p className="eyebrow">BUILD THE FUNDAMENTALS</p><h1>Your next line starts here.</h1><p className="subtle">Read the problem. Test your thinking. Submit with confidence.</p></div><div className="session-label"><span className="dot"/>Account practice session<small>No hiring assessment is active</small></div></section>
      <div className="notice"><strong>Signed-in practice</strong><span>{data.executionReady ? "Run checks public samples; Submit also checks hidden cases using your configured Judge0 service. Practice is separate from hiring assessments." : "Editor and saving are ready. Code execution needs a configured Judge0 service."}</span></div>
      <div className="workspace">
        <section className="panel problem-panel" aria-label="Problem details"><nav className="tabs" aria-label="Problem sections"><button className={tab === "problem" ? "active" : ""} onClick={() => setTab("problem")} aria-pressed={tab === "problem"}>Description</button><button className={tab === "history" ? "active" : ""} onClick={() => setTab("history")} aria-pressed={tab === "history"}>Activity <span>{data.history.length}</span></button></nav>
          <div className="problem-content">{tab === "problem" ? <><div className="problem-meta"><span className="easy">{problem.difficulty}</span><span>{problem.topic}</span></div><h2>01. {problem.title}</h2><p>{problem.description}</p><h3>Input</h3><p>{problem.inputFormat}</p><h3>Output</h3><p>{problem.outputFormat}</p><h3>Constraints</h3><ul>{problem.constraints.map(c => <li key={c}>{c}</li>)}</ul><h3>Examples</h3>{problem.examples.map((example, i) => <div className="example" key={i}><div className="example-title">Example {i + 1}</div><div className="io"><div><span>INPUT</span><pre>{example.input}</pre></div><div><span>OUTPUT</span><pre>{example.output}</pre></div></div><p>{example.explanation}</p></div>)}</> : <><p className="eyebrow">YOUR PRACTICE ACTIVITY</p><h2>Recent activity</h2><p className="subtle">Last 20 runs and submissions, retained for up to 7 days on this server. Practice is separate from hiring scores.</p>{data.history.length === 0 ? <div className="empty">No activity yet. Run the examples to begin.</div> : <ul className="history">{data.history.map(h => <li key={h.id}><button onClick={() => { setResult(h); setError(""); }}><span><b>{h.verdict}</b><small>{h.mode === "run" ? "Sample run" : "Submission"} · {h.language} · {new Date(h.createdAt).toLocaleTimeString()}</small></span><span>{h.state === "completed" ? `${h.passed}/${h.total}` : h.state}</span></button></li>)}</ul>}</>}</div>
        </section>
        <div className="right-column"><section className="panel editor-panel" aria-label="Code editor"><div className="editor-toolbar"><label htmlFor="language">Language</label><select id="language" value={language} disabled={dirty} title={dirty ? "Wait for the draft to save before switching" : "Select language"} onChange={e => { const next = e.target.value as Language; setLanguage(next); setSource(data.drafts[next] ?? problem.starters[next]); setDirty(false); }}><option value="python">Python</option><option value="javascript">JavaScript</option></select><span className="save-status" aria-live="polite">{save}</span></div><Editor height="410px" language={language} value={source} theme={dark ? "vs-dark" : "vs"} onChange={value => change(value ?? "")} loading={<p className="editor-loading">Loading local editor…</p>} options={{ minimap: { enabled: false }, fontSize: 14, lineHeight: 24, padding: { top: 20 }, scrollBeyondLastLine: false, automaticLayout: true, tabSize: 4, wordWrap: "on", ariaLabel: "Solution code" }}/><div className="editor-footer"><span>Read stdin · write stdout</span><button className="text-button" onClick={() => { if (confirm("Replace this draft with starter code?")) change(problem.starters[language]); }}>Reset code</button></div><div className="actions"><p>Run checks samples.<br/><strong>Submit also checks hidden cases.</strong></p><button disabled={running || !source.trim()} onClick={() => execute("run")}>{running ? "Working…" : "▷ Run samples"}</button><button className="primary" disabled={running || !source.trim()} onClick={() => execute("submit")}>Submit →</button></div></section>
          <section className="panel results" aria-label="Execution results"><div className="results-title"><h3>Results</h3><span>{result ? result.mode === "run" ? "SAMPLE RUN" : "SUBMISSION" : "READY WHEN YOU ARE"}</span></div>{error && <p className="error" role="alert">{error}</p>}{!result ? <div className="empty"><span className="terminal-icon">&gt;_</span><b>No execution yet</b><p>Your verdicts will appear here. Nothing is marked accepted until the execution service returns a result.</p></div> : <div aria-live="polite"><div className="verdict"><strong>{result.verdict}</strong><span>{result.state === "completed" ? `${result.passed} / ${result.total} passed` : result.state === "pending" ? "Checking execution status…" : "No score assigned"}</span></div>{result.cases.map(c => <div className="case" key={c.index}><span>{c.label}</span><b className={c.passed ? "pass" : "fail"}>{c.verdict}</b>{c.input !== undefined && <details><summary>View sample output</summary><div className="case-output"><p>Expected</p><pre>{c.expected}</pre><p>Actual</p><pre>{c.actual || "(no output)"}</pre></div></details>}</div>)}</div>}</section>
        </div>
      </div><footer className="page-footer"><span>CodeBench · Practice workspace</span><span>Practice results are separate from invited assessments.</span></footer>
    </main>
  </>;
}
