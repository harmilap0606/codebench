"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Editor, { loader } from "@monaco-editor/react";
import type { Language } from "@/lib/contracts";
import styles from "./free-practice-editor.module.css";

loader.config({ paths: { vs: "/monaco/vs" } });

type EditorData = { drafts: Partial<Record<Language, string>>; executionReady: boolean };
type RunResult = {
  id: string;
  createdAt: string;
  state: "pending" | "completed" | "error";
  status: string;
  stdout: string;
  diagnostic: string;
  time: string | null;
  memory: number | null;
};

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options);
  if (response.status === 401) {
    window.location.assign("/login");
    throw new Error("Sign in to use the practice editor.");
  }
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "The request could not be completed.");
  return data as T;
}

export default function FreePracticeEditor() {
  const [data, setData] = useState<EditorData>();
  const [language, setLanguage] = useState<Language>("python");
  const [source, setSource] = useState("");
  const [stdin, setStdin] = useState("");
  const [saveStatus, setSaveStatus] = useState("Loading your editor");
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [run, setRun] = useState<RunResult>();
  const [busy, setBusy] = useState(false);
  const [dark, setDark] = useState(true);
  const saveChain = useRef(Promise.resolve());
  const editVersion = useRef(0);

  useEffect(() => {
    request<EditorData>("/api/practice/editor")
      .then(value => {
        setData(value);
        setSource(value.drafts.python ?? "");
        setSaveStatus("Saved to your account");
      })
      .catch(cause => setLoadError(cause instanceof Error ? cause.message : "Unable to load your editor."));
    const media = matchMedia("(prefers-color-scheme: dark)");
    const update = () => setDark(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!data || saveStatus !== "Unsaved changes") return;
    const version = editVersion.current;
    const timer = setTimeout(() => {
      saveChain.current = saveChain.current.then(async () => {
        try {
          await request("/api/draft", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ language, source }),
          });
          if (editVersion.current === version) setSaveStatus("Saved to your account");
        } catch (cause) {
          if (editVersion.current === version) setSaveStatus(cause instanceof Error ? "Not saved · check connection" : "Not saved");
        }
      });
    }, 700);
    return () => clearTimeout(timer);
  }, [data, language, saveStatus, source]);

  useEffect(() => {
    if (!run || run.state !== "pending") return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const updated = await request<RunResult>(`/api/practice/runs/${run.id}`);
        if (cancelled) return;
        setRun(updated);
        setError("");
        if (updated.state === "pending") timer = setTimeout(poll, 1200);
      } catch (cause) {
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
  }, [run?.id, run?.state]);

  function updateSource(value: string) {
    editVersion.current++;
    setSource(value);
    setSaveStatus("Unsaved changes");
  }

  async function execute() {
    setBusy(true);
    setError("");
    setRun(undefined);
    try {
      const result = await request<RunResult>("/api/practice/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language, source, stdin }),
      });
      setRun(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to run code.");
    } finally {
      setBusy(false);
    }
  }

  const running = busy || run?.state === "pending";
  return <>
    <header className={styles.header}>
      <Link className={styles.brand} href="/dashboard"><span className={styles.brandMark}>CB</span>CodeBench</Link>
      <span className={styles.crumb}>Practice <span aria-hidden="true">/</span> Code editor</span>
    </header>
    <main className={styles.shell}>
      <section className={styles.intro}>
        <div><p className={styles.eyebrow}>PERSONAL CODE EDITOR</p><h1>Write and run code.</h1><p>Use the blank editor to experiment with Python or JavaScript. Enter input if your program reads from stdin.</p></div>
        <span className={styles.session}>Signed-in practice session</span>
      </section>
      <div className={styles.notice}>
        <strong>Independent practice</strong>
        {data?.executionReady ? "Runs execute in the configured Judge0 service with network access disabled and resource limits. Practice runs are separate from hiring assessments." : "Your code editor and drafts are available. Code execution requires a configured Judge0 service."}
      </div>
      <section className={styles.panel} aria-label="Code editor">
        <div className={styles.toolbar}>
          <label htmlFor="practice-language">Language</label>
          <select id="practice-language" className={styles.language} value={language} disabled={saveStatus === "Unsaved changes" || !data} onChange={event => {
            const next = event.target.value as Language;
            setLanguage(next);
            setSource(data?.drafts[next] ?? "");
            setSaveStatus("Saved to your account");
            setError("");
            setRun(undefined);
          }}>
            <option value="python">Python</option>
            <option value="javascript">JavaScript</option>
          </select>
          <span className={styles.saveStatus} aria-live="polite">{loadError || saveStatus}</span>
        </div>
        <div className={styles.editor}>
          {data && <Editor height="480px" language={language} value={source} theme={dark ? "vs-dark" : "vs"} onChange={value => updateSource(value ?? "")} loading={<p>Loading local editor…</p>} options={{
            minimap: { enabled: false }, fontSize: 14, lineHeight: 24, padding: { top: 16 },
            scrollBeyondLastLine: false, automaticLayout: true, tabSize: 4, wordWrap: "on", ariaLabel: "Practice code",
          }}/>}
        </div>
        <div className={styles.inputSection}>
          <label htmlFor="practice-stdin">Standard input (optional)</label>
          <textarea id="practice-stdin" className={styles.stdin} maxLength={8192} value={stdin} onChange={event => setStdin(event.target.value)} placeholder="Input passed to your program"/>
        </div>
        {error && <p className={styles.error} role="alert">{error}</p>}
        <div className={styles.actions}>
          <p>{run ? `${run.status}${run.time ? ` · ${run.time}s` : ""}${run.memory !== null ? ` · ${run.memory} KB` : ""}` : "Output appears below after a run."}</p>
          <button className={styles.runButton} disabled={!data?.executionReady || running || !source.trim()} onClick={execute}>{running ? "Running…" : "Run code"}</button>
        </div>
      </section>
      <section className={`${styles.panel} ${styles.result}`} aria-label="Run output" aria-live="polite">
        <h2>Output</h2>
        {run?.state === "pending" ? <p>{run.status}…</p> : run ? <>
          <p className={styles.resultLabel}>Standard output</p>
          <pre className={styles.output}>{run.stdout || "(no output)"}</pre>
          {run.diagnostic && <><p className={styles.resultLabel}>Diagnostics</p><pre className={`${styles.output} ${styles.diagnostic}`}>{run.diagnostic}</pre></>}
        </> : <p className={styles.output}>Run your code to see its output here.</p>}
      </section>
    </main>
  </>;
}
