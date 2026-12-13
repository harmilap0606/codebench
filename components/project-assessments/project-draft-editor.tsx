"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Editor, { loader } from "@monaco-editor/react";
import { projectBriefSchema, type ProjectBrief } from "@/lib/ai/project-brief";
import { useVoiceBrief, VOICE_BRIEF_LANGUAGES } from "@/lib/ai/use-voice-brief";
import { PROJECT_RUNTIME_PROFILES } from "@/lib/project-assessments/runtime-profiles";
import styles from "./project-assessments.module.css";

loader.config({ paths: { vs: "/monaco/vs" } });

type ProjectFile = { path: string; role: "CANDIDATE" | "VISIBLE_TEST" | "PRIVATE_GRADER" | "REFERENCE" | "RUNTIME"; content: string; editable: boolean; sizeBytes: number; sha256: string };
type ProjectDraft = {
  id: string; assessmentVersionId: string; revision: number; state: string; title: string; description: string;
  difficulty: "EASY" | "INTERMEDIATE" | "HARD"; durationMinutes: number; runtimeProfileId: string;
  commands: { install: string | null; build: string | null; run: string; test: string };
  previewEnabled: boolean; previewPort: number | null; contentHash: string; files: ProjectFile[];
};
type Validation = { revision: number; contentHash: string; valid: boolean; errors: string[]; warnings: string[] };
type Preview = { revision: number; contentHash: string; title: string; description: string; files: ProjectFile[] };
type GeneratedProject = { title: string; description: string; difficulty: ProjectDraft["difficulty"]; durationMinutes: number; runtimeProfileId: string; commands: ProjectDraft["commands"]; files: ProjectFile[] };
type GenerationStatus = "QUEUED" | "RUNNING" | "NEEDS_REVIEW" | "FAILED" | "ACCEPTED" | "DISCARDED";
type ProjectTemplateChoice = { id: string; label: string; summary: string };
type ProjectBriefExtraction = {
  brief: ProjectBrief;
  missingFields: string[];
  followUpQuestions: string[];
  provider: "groq" | "ollama";
  model: string;
  promptVersion: string;
};

const roleNames: Record<ProjectFile["role"], string> = {
  CANDIDATE: "Candidate file", VISIBLE_TEST: "Visible test", PRIVATE_GRADER: "Private grader",
  REFERENCE: "Reference solution", RUNTIME: "Runtime asset",
};
const languageFor = (path: string) => {
  const ext = path.split(".").pop()?.toLowerCase();
  return ({ ts: "typescript", tsx: "typescript", js: "javascript", jsx: "javascript", py: "python", json: "json", md: "markdown", html: "html", css: "css", yml: "yaml", yaml: "yaml", sh: "shell", sql: "sql" } as Record<string, string>)[ext ?? ""] ?? "plaintext";
};

async function responseJson<T>(response: Response): Promise<T> {
  let data: { error?: string } & T;
  try { data = await response.json(); }
  catch { throw new Error(`CodeBench returned a non-JSON response (HTTP ${response.status}). Refresh the page and retry.`); }
  if (!response.ok) throw new Error(data.error ?? "The request could not be completed.");
  return data;
}

export default function ProjectDraftEditor({ initial, readOnly = false }: { initial: ProjectDraft; readOnly?: boolean }) {
  const [draft, setDraft] = useState(initial);
  const [files, setFiles] = useState(initial.files);
  const [selectedPath, setSelectedPath] = useState(initial.files[0]?.path ?? "");
  const [details, setDetails] = useState({
    title: initial.title, description: initial.description, difficulty: initial.difficulty,
    durationMinutes: initial.durationMinutes, runtimeProfileId: initial.runtimeProfileId,
    install: initial.commands.install ?? "", build: initial.commands.build ?? "",
    run: initial.commands.run, test: initial.commands.test,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [validation, setValidation] = useState<Validation>();
  const [preview, setPreview] = useState<Preview>();
  const [generationPrompt, setGenerationPrompt] = useState("");
  const [projectBriefExtraction, setProjectBriefExtraction] = useState<ProjectBriefExtraction>();
  const [briefError, setBriefError] = useState("");
  const voice = useVoiceBrief({
    text: generationPrompt,
    onChangeText: (next) => {
      setGenerationPrompt(next);
      setProjectBriefExtraction(undefined);
      setBriefError("");
    },
  });
  const [generationJobId, setGenerationJobId] = useState("");
  const [generationStatus, setGenerationStatus] = useState<GenerationStatus>();
  const [generatedProject, setGeneratedProject] = useState<GeneratedProject>();
  const [generationError, setGenerationError] = useState("");
  const [templates, setTemplates] = useState<ProjectTemplateChoice[]>([]);
  const [templateId, setTemplateId] = useState("frontend-catalog-v1");
  const zipInput = useRef<HTMLInputElement>(null);
  const currentFile = files.find(file => file.path === selectedPath);
  const filesDirty = JSON.stringify(files) !== JSON.stringify(draft.files);
  const detailsDirty = details.title !== draft.title || details.description !== draft.description || details.difficulty !== draft.difficulty || details.durationMinutes !== draft.durationMinutes || details.runtimeProfileId !== draft.runtimeProfileId || details.install !== (draft.commands.install ?? "") || details.build !== (draft.commands.build ?? "") || details.run !== draft.commands.run || details.test !== draft.commands.test;

  useEffect(() => {
    if (!filesDirty && !detailsDirty) return;
    const guard = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [filesDirty, detailsDirty]);

  const tree = useMemo(() => [...files].sort((a, b) => a.path.localeCompare(b.path)), [files]);

  useEffect(() => {
    void fetch(`/api/project-drafts/${draft.id}/template`, { cache: "no-store" })
      .then(response => responseJson<{ templates: ProjectTemplateChoice[] }>(response))
      .then(data => setTemplates(data.templates))
      .catch(() => setTemplates([]));
  }, [draft.id]);

  useEffect(() => {
    if (!generationJobId || (generationStatus !== "QUEUED" && generationStatus !== "RUNNING")) return;
    let stopped = false;
    const poll = async () => {
      try {
        const status = await responseJson<{ status: GenerationStatus; progress: number; error: string | null; result?: GeneratedProject }>(
          await fetch(`/api/project-generation-jobs/${generationJobId}`, { cache: "no-store" }),
        );
        if (stopped) return;
        setGenerationStatus(status.status);
        setGeneratedProject(status.result);
        setGenerationError(status.error ?? "");
      } catch (cause) {
        if (!stopped) setGenerationError(cause instanceof Error ? cause.message : "Could not check project generation status.");
      }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 2000);
    return () => { stopped = true; window.clearInterval(timer); };
  }, [generationJobId, generationStatus]);

  async function saveFiles() {
    setBusy(true); setError(""); setMessage("");
    try {
      const data = await responseJson<{ draft: ProjectDraft }>(await fetch(`/api/project-drafts/${draft.id}/files`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revision: draft.revision, files: files.map(({ path, role, content, editable }) => ({ path, role, content, editable })) }),
      }));
      setDraft(data.draft); setFiles(data.draft.files); setValidation(undefined); setPreview(undefined);
      setMessage(`File tree saved · revision ${data.draft.revision}`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save project files."); }
    finally { setBusy(false); }
  }

  async function saveDetails() {
    setBusy(true); setError(""); setMessage("");
    try {
      const data = await responseJson<{ draft: ProjectDraft }>(await fetch(`/api/project-drafts/${draft.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revision: draft.revision, title: details.title, description: details.description,
          difficulty: details.difficulty, durationMinutes: Number(details.durationMinutes), runtimeProfileId: details.runtimeProfileId,
          commands: { install: details.install || null, build: details.build || null, run: details.run, test: details.test } }),
      }));
      setDraft(data.draft); setDetails(current => ({ ...current, title: data.draft.title, description: data.draft.description,
        difficulty: data.draft.difficulty, durationMinutes: data.draft.durationMinutes, runtimeProfileId: data.draft.runtimeProfileId,
        install: data.draft.commands.install ?? "", build: data.draft.commands.build ?? "", run: data.draft.commands.run, test: data.draft.commands.test }));
      setValidation(undefined); setPreview(undefined); setMessage(`Project details saved · revision ${data.draft.revision}`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save project details."); }
    finally { setBusy(false); }
  }

  async function validate() {
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await responseJson<Validation>(await fetch(`/api/project-drafts/${draft.id}/validate`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revision: draft.revision, contentHash: draft.contentHash }),
      }));
      setValidation(result); setPreview(undefined); setMessage(`Validated saved revision ${result.revision}`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Validation failed."); }
    finally { setBusy(false); }
  }

  async function loadPreview() {
    setBusy(true); setError("");
    try {
      const query = new URLSearchParams({ revision: String(draft.revision), contentHash: draft.contentHash });
      const result = await responseJson<Preview>(await fetch(`/api/project-drafts/${draft.id}/preview?${query}`, { cache: "no-store" }));
      setPreview(result); setValidation(undefined);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Preview could not be loaded."); }
    finally { setBusy(false); }
  }

  async function loadTemplate() {
    const template = templates.find(value => value.id === templateId);
    if (!template) { setError("Choose an available template first."); return; }
    if ((filesDirty || files.length > 0) && !confirm(`Replace the entire current file tree with “${template.label}”, including its hidden grader and reference files?`)) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const data = await responseJson<{ draft: ProjectDraft }>(await fetch(`/api/project-drafts/${draft.id}/template`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ templateId, revision: draft.revision }),
      }));
      setDraft(data.draft); setFiles(data.draft.files); setSelectedPath(data.draft.files[0]?.path ?? "");
      setDetails({ title: data.draft.title, description: data.draft.description, difficulty: data.draft.difficulty, durationMinutes: data.draft.durationMinutes,
        runtimeProfileId: data.draft.runtimeProfileId, install: data.draft.commands.install ?? "", build: data.draft.commands.build ?? "", run: data.draft.commands.run, test: data.draft.commands.test });
      setValidation(undefined); setPreview(undefined);
      setMessage(`${template.label} loaded · revision ${data.draft.revision}. Review file roles before publishing.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load the starter template."); }
    finally { setBusy(false); }
  }

  async function importZip(file?: File) {
    if (!file) return;
    if ((filesDirty || files.length > 0) && !confirm("Replace the entire current file tree with the ZIP contents? Existing files will be replaced.")) {
      if (zipInput.current) zipInput.current.value = "";
      return;
    }
    setBusy(true); setError(""); setMessage("");
    try {
      const form = new FormData();
      form.set("revision", String(draft.revision));
      form.set("archive", file);
      const data = await responseJson<{ draft: ProjectDraft; importedCount: number }>(await fetch(`/api/project-drafts/${draft.id}/import`, { method: "POST", body: form }));
      setDraft(data.draft); setFiles(data.draft.files); setSelectedPath(data.draft.files[0]?.path ?? "");
      setValidation(undefined); setPreview(undefined);
      setMessage(`Imported ${data.importedCount} files · revision ${data.draft.revision}. Review file roles before publishing.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not import the ZIP archive."); }
    finally { setBusy(false); if (zipInput.current) zipInput.current.value = ""; }
  }

  async function generateProject() {
    if (filesDirty || detailsDirty) { setError("Save your current changes before generating a project."); return; }
    if (!generationPrompt.trim()) { setError("Describe the role, task, requirements, and expected behavior first."); return; }
    setBusy(true); setError(""); setMessage(""); setGenerationError(""); setGeneratedProject(undefined);
    try {
      const result = await responseJson<{ job: { id: string; status: GenerationStatus; progress: number } }>(await fetch(`/api/project-drafts/${draft.id}/generation`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revision: draft.revision, prompt: generationPrompt }),
      }));
      setGenerationJobId(result.job.id); setGenerationStatus(result.job.status);
      setMessage("Project generation queued. You can keep this page open while the worker prepares the files.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not start project generation."); }
    finally { setBusy(false); }
  }

  async function extractProjectBrief() {
    if (!generationPrompt.trim()) { setBriefError("Enter a project brief to extract."); return; }
    setBusy(true); setBriefError(""); setMessage("");
    try {
      const result = await responseJson<Omit<ProjectBriefExtraction, "brief"> & { brief: unknown }>(await fetch(`/api/project-drafts/${draft.id}/brief`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revision: draft.revision, text: generationPrompt }),
        signal: AbortSignal.timeout(610000),
      }));
      const parsed = projectBriefSchema.safeParse(result.brief);
      if (!parsed.success) throw new Error("The AI provider returned project details outside the supported fields.");
      if ((result.provider !== "groq" && result.provider !== "ollama") || typeof result.model !== "string" || !Array.isArray(result.missingFields) || !Array.isArray(result.followUpQuestions)) {
        throw new Error("CodeBench returned an invalid project brief response.");
      }
      setProjectBriefExtraction({ ...result, brief: parsed.data });
      setMessage(`Project brief extracted with ${result.provider} · ${result.model}. Review it before applying.`);
    } catch (cause) {
      setBriefError(cause instanceof Error && cause.name === "TimeoutError"
        ? "Project brief extraction timed out. Check the configured AI provider or choose a smaller/faster model."
        : cause instanceof Error ? cause.message : "Could not extract the project brief.");
    } finally { setBusy(false); }
  }

  function updateProjectBrief<K extends keyof ProjectBrief>(key: K, value: ProjectBrief[K]) {
    setProjectBriefExtraction(current => current
      ? { ...current, brief: { ...current.brief, [key]: value } }
      : current);
  }

  function applyProjectBrief() {
    const brief = projectBriefExtraction?.brief;
    if (!brief) return;
    setDetails(current => ({
      ...current,
      ...(brief.title !== undefined ? { title: brief.title } : {}),
      ...(brief.description !== undefined ? { description: brief.description } : {}),
      ...(brief.difficulty !== undefined ? { difficulty: brief.difficulty } : {}),
      ...(brief.durationMinutes !== undefined ? { durationMinutes: brief.durationMinutes } : {}),
      ...(brief.runtimeProfileId !== undefined ? { runtimeProfileId: brief.runtimeProfileId } : {}),
    }));
    setValidation(undefined); setPreview(undefined);
    setMessage("Extracted details applied to the unsaved project form. Review and save; project files were not changed.");
  }

  async function reviewGeneratedProject(action: "ACCEPT" | "DISCARD") {
    if (!generationJobId) return;
    if (action === "ACCEPT" && !confirm("Replace the current saved draft with this generated project? This includes its prompt, files, commands, tests, and reference solution.")) return;
    setBusy(true); setError("");
    try {
      const result = await responseJson<{ discarded: boolean; draft?: ProjectDraft }>(await fetch(`/api/project-generation-jobs/${generationJobId}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, revision: draft.revision }),
      }));
      if (result.discarded) {
        setGenerationStatus("DISCARDED"); setGeneratedProject(undefined); setMessage("Generated project discarded. Your saved draft was not changed.");
      } else if (result.draft) {
        const next = result.draft;
        setDraft(next); setFiles(next.files); setSelectedPath(next.files[0]?.path ?? "");
        setDetails({ title: next.title, description: next.description, difficulty: next.difficulty, durationMinutes: next.durationMinutes,
          runtimeProfileId: next.runtimeProfileId, install: next.commands.install ?? "", build: next.commands.build ?? "", run: next.commands.run, test: next.commands.test });
        setValidation(undefined); setPreview(undefined); setGeneratedProject(undefined); setGenerationStatus("ACCEPTED");
        setMessage(`Generated project accepted · revision ${next.revision}. Review file roles and validate before publishing.`);
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not review the generated project."); }
    finally { setBusy(false); }
  }

  function addFile() {
    const input = prompt("Project-relative file path (for example src/index.js):");
    if (!input) return;
    const path = input.trim().replaceAll("\\", "/");
    if (!path || files.some(file => file.path.toLowerCase() === path.toLowerCase())) { setError("Enter a unique project-relative file path."); return; }
    setFiles(current => [...current, { path, role: "CANDIDATE", content: "", editable: true, sizeBytes: 0, sha256: "" }]);
    setSelectedPath(path); setError(""); setValidation(undefined);
  }

  function renameFile(file: ProjectFile) {
    const input = prompt("New project-relative path:", file.path);
    if (!input || input === file.path) return;
    const path = input.trim().replaceAll("\\", "/");
    if (files.some(value => value.path !== file.path && value.path.toLowerCase() === path.toLowerCase())) { setError("A file already uses that path."); return; }
    setFiles(current => current.map(value => value.path === file.path ? { ...value, path } : value));
    setSelectedPath(path); setValidation(undefined);
  }

  function deleteFile(file: ProjectFile) {
    if (!confirm(`Remove ${file.path} from this project?`)) return;
    const next = files.filter(value => value.path !== file.path);
    setFiles(next); setSelectedPath(next[0]?.path ?? ""); setValidation(undefined);
  }

  return <div className={styles.editorPage}>
    <header className={styles.editorHeader}><div><p className={styles.eyebrow}>{draft.state} · revision {draft.revision}</p><h1>{draft.title}</h1><p>Multi-file project authoring</p></div><div className={styles.headerActions}>
      {!readOnly && <div className={styles.headerActions}><select aria-label="Project template" disabled={busy || templates.length === 0} value={templateId} onChange={event => setTemplateId(event.target.value)}>{templates.map(template => <option value={template.id} key={template.id}>{template.label}</option>)}</select><button className={styles.secondaryButton} disabled={busy || templates.length === 0} onClick={loadTemplate}>Load template</button></div>}
      {!readOnly && <><input ref={zipInput} hidden type="file" accept=".zip,application/zip" onChange={event => void importZip(event.target.files?.[0])}/><button className={styles.secondaryButton} disabled={busy} onClick={() => zipInput.current?.click()}>Import ZIP</button></>}
      <a className={styles.secondaryButton} href={`/api/project-drafts/${draft.id}/manifest`}>Export manifest</a>
      <button className={styles.secondaryButton} disabled={busy || filesDirty || detailsDirty} onClick={validate}>Validate saved revision</button>
      <button className={styles.primaryButton} disabled={busy || filesDirty || detailsDirty} onClick={loadPreview}>Candidate preview</button>
    </div></header>
    <div className={styles.statusLine} aria-live="polite">{busy ? "Working…" : error || message || (filesDirty || detailsDirty ? "Unsaved changes" : "Saved to CodeBench")}</div>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {readOnly && <p className={styles.notice}>Administrator view is read-only.</p>}
    {!readOnly && <section className={styles.detailsPanel}>
      <div className={styles.sectionTitle}><div><h2>Project brief assistant</h2><p>Speak or type your project requirements to extract editable project details or generate a complete project bundle for review.</p></div><div className={styles.headerActions}><select aria-label="Voice language" value={voice.voiceLanguage} disabled={busy || voice.listening || generationStatus === "QUEUED" || generationStatus === "RUNNING"} onChange={event => voice.setVoiceLanguage(event.target.value)}>{VOICE_BRIEF_LANGUAGES.map(([locale, label]) => <option key={locale} value={locale}>{label}</option>)}</select><button type="button" className={voice.listening ? styles.primaryButton : styles.secondaryButton} disabled={busy || generationStatus === "QUEUED" || generationStatus === "RUNNING"} onClick={voice.toggleVoiceInput}>{voice.listening ? "⏹ Stop speaking" : "🎙 Speak brief"}</button></div></div>
      <label>Project brief<textarea rows={5} maxLength={16000} disabled={busy || voice.listening || generationStatus === "QUEUED" || generationStatus === "RUNNING"} value={generationPrompt} onChange={event => { setGenerationPrompt(event.target.value); setProjectBriefExtraction(undefined); setBriefError(""); }} placeholder="Describe the role, project task, expected behavior, difficulty, time limit, and technology stack. Do not include secrets." /></label>
      {voice.listening && <p className={styles.runtimeNote} aria-live="polite">Listening… {voice.interimTranscript}</p>}
      {voice.voiceError && <p className={styles.error} role="alert">{voice.voiceError}</p>}
      <div className={styles.saveBar}><span>{generationStatus === "QUEUED" || generationStatus === "RUNNING" ? `Generation ${generationStatus.toLowerCase()}…` : generationStatus === "NEEDS_REVIEW" ? "Generated files are ready for review" : generationError}</span><button className={styles.secondaryButton} disabled={busy || voice.listening || !generationPrompt.trim() || generationStatus === "QUEUED" || generationStatus === "RUNNING"} onClick={extractProjectBrief}>Extract details with AI</button><button className={styles.primaryButton} disabled={busy || voice.listening || filesDirty || detailsDirty || !generationPrompt.trim() || generationStatus === "QUEUED" || generationStatus === "RUNNING" || generationStatus === "NEEDS_REVIEW"} onClick={generateProject}>Generate project</button></div>
      {briefError && <p className={styles.error} role="alert">{briefError}</p>}
      {projectBriefExtraction && <div className={styles.resultPanel} aria-live="polite">
        <p>Source: {projectBriefExtraction.provider} · {projectBriefExtraction.model} · {projectBriefExtraction.promptVersion}</p>
        <p>Review and edit these suggestions. Extraction does not save the draft or create/replace any project files, tests, or solutions.</p>
        {projectBriefExtraction.followUpQuestions.length > 0 && <><p>Not found in the brief:</p><ul>{projectBriefExtraction.followUpQuestions.map(question => <li key={question}>{question}</li>)}</ul></>}
        <div className={styles.detailsGrid}>
          <label>Suggested title<input maxLength={160} value={projectBriefExtraction.brief.title ?? ""} onChange={event => updateProjectBrief("title", event.target.value || undefined)} /></label>
          <label>Suggested difficulty<select value={projectBriefExtraction.brief.difficulty ?? ""} onChange={event => updateProjectBrief("difficulty", event.target.value ? event.target.value as ProjectBrief["difficulty"] : undefined)}><option value="">Not specified</option><option value="EASY">EASY</option><option value="INTERMEDIATE">INTERMEDIATE</option><option value="HARD">HARD</option></select></label>
          <label>Suggested duration (minutes)<input type="number" min={1} max={480} value={projectBriefExtraction.brief.durationMinutes ?? ""} onChange={event => updateProjectBrief("durationMinutes", event.target.value ? Number(event.target.value) : undefined)} /></label>
          <label>Suggested runtime profile<select value={projectBriefExtraction.brief.runtimeProfileId ?? ""} onChange={event => updateProjectBrief("runtimeProfileId", event.target.value || undefined)}><option value="">Not specified</option>{PROJECT_RUNTIME_PROFILES.map(profile => <option key={profile.id} value={profile.id}>{profile.label}</option>)}</select></label>
          <label className={styles.fullWidth}>Candidate instructions<textarea rows={5} maxLength={20000} value={projectBriefExtraction.brief.description ?? ""} onChange={event => updateProjectBrief("description", event.target.value || undefined)} /></label>
        </div>
        <div className={styles.saveBar}><span>Applying only updates the unsaved details form. Save the details separately.</span><button className={styles.primaryButton} disabled={busy || Object.keys(projectBriefExtraction.brief).length === 0} onClick={applyProjectBrief}>Apply extracted details</button></div>
      </div>}
      {generationError && <p className={styles.error} role="alert">{generationError}</p>}
      {generatedProject && generationStatus === "NEEDS_REVIEW" && <div className={styles.resultPanel}>
        <h3>Review generated project: {generatedProject.title}</h3><p>{generatedProject.description}</p>
        <p>{generatedProject.files.length} files · {generatedProject.files.filter(file => file.role === "CANDIDATE").length} candidate · {generatedProject.files.filter(file => file.role === "VISIBLE_TEST").length} visible tests · {generatedProject.files.filter(file => file.role === "PRIVATE_GRADER").length} private grader · {generatedProject.files.filter(file => file.role === "REFERENCE").length} reference files</p>
        <div className={styles.previewFiles}>{generatedProject.files.map(file => <details key={file.path}><summary>{file.path} · {roleNames[file.role]}</summary><pre>{file.content}</pre></details>)}</div>
        <div className={styles.saveBar}><span>Generation never changes the draft until you accept.</span><button className={styles.secondaryButton} disabled={busy} onClick={() => void reviewGeneratedProject("DISCARD")}>Discard result</button><button className={styles.primaryButton} disabled={busy || filesDirty || detailsDirty} onClick={() => void reviewGeneratedProject("ACCEPT")}>Accept and replace draft</button></div>
      </div>}
    </section>}
    <section className={styles.detailsPanel}>
      <div className={styles.sectionTitle}><div><h2>Question details</h2><p>Set the candidate instructions and expected runtime commands.</p></div>{!readOnly && <button className={styles.secondaryButton} disabled={busy || !detailsDirty} onClick={saveDetails}>Save details</button>}</div>
      <div className={styles.detailsGrid}>
        <label>Title<input disabled={readOnly} maxLength={160} value={details.title} onChange={event => setDetails({ ...details, title: event.target.value })}/></label>
        <label>Difficulty<select disabled={readOnly} value={details.difficulty} onChange={event => setDetails({ ...details, difficulty: event.target.value as ProjectDraft["difficulty"] })}><option>EASY</option><option>INTERMEDIATE</option><option>HARD</option></select></label>
        <label>Duration (minutes)<input disabled={readOnly} type="number" min={1} max={480} value={details.durationMinutes} onChange={event => setDetails({ ...details, durationMinutes: Number(event.target.value) })}/></label>
        <label>Runtime profile<select disabled={readOnly} value={details.runtimeProfileId} onChange={event => setDetails({ ...details, runtimeProfileId: event.target.value })}>{PROJECT_RUNTIME_PROFILES.map(profile => <option key={profile.id} value={profile.id}>{profile.label} · authoring only</option>)}</select></label>
        <label className={styles.fullWidth}>Candidate instructions<textarea disabled={readOnly} rows={4} maxLength={20000} value={details.description} onChange={event => setDetails({ ...details, description: event.target.value })}/></label>
      </div>
      <div className={styles.commandsGrid}><label>Install command<input disabled={readOnly} placeholder="npm ci" value={details.install} onChange={event => setDetails({ ...details, install: event.target.value })}/></label><label>Build command<input disabled={readOnly} placeholder="Optional" value={details.build} onChange={event => setDetails({ ...details, build: event.target.value })}/></label><label>Run command<input disabled={readOnly} value={details.run} onChange={event => setDetails({ ...details, run: event.target.value })}/></label><label>Test command<input disabled={readOnly} value={details.test} onChange={event => setDetails({ ...details, test: event.target.value })}/></label></div>
      <p className={styles.runtimeNote}>Commands are descriptive metadata only; grading uses the fixed harness for the selected runtime. Project publication stays blocked until the isolated runner image and sandbox are deployed and verified.</p>
    </section>
    <section className={styles.workspace} aria-label="Multi-file project workspace">
      <aside className={styles.fileSidebar}><div className={styles.fileHeader}><div><strong>EXPLORER</strong><small>{files.length} files</small></div>{!readOnly && <button title="Add file" aria-label="Add file" onClick={addFile}>+</button>}</div>
        <div className={styles.fileTree}>{tree.map(file => <div className={`${styles.fileRow} ${selectedPath === file.path ? styles.fileSelected : ""}`} key={file.path}><button onClick={() => setSelectedPath(file.path)}><span aria-hidden="true">{file.path.split("/").pop()?.includes(".") ? "▤" : "▰"}</span>{file.path}</button>{!readOnly && <button className={styles.fileMenu} aria-label={`Actions for ${file.path}`} title="Rename or remove" onClick={() => { const action = prompt("Type rename or delete:", "rename"); if (action === "rename") renameFile(file); else if (action === "delete") deleteFile(file); }}>⋯</button>}</div>)}</div>
      </aside>
      <div className={styles.editorSurface}>
        {currentFile ? <><div className={styles.fileTabs}><span>{currentFile.path}</span><div><label>Visibility<select disabled={readOnly} value={currentFile.role} onChange={event => setFiles(values => values.map(file => file.path === currentFile.path ? { ...file, role: event.target.value as ProjectFile["role"] } : file))}>{Object.entries(roleNames).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label><label className={styles.editableToggle}><input disabled={readOnly} type="checkbox" checked={currentFile.editable} onChange={event => setFiles(values => values.map(file => file.path === currentFile.path ? { ...file, editable: event.target.checked } : file))}/> Candidate can edit</label></div></div>
          <Editor height="520px" path={currentFile.path} language={languageFor(currentFile.path)} value={currentFile.content} onChange={value => setFiles(values => values.map(file => file.path === currentFile.path ? { ...file, content: value ?? "" } : file))} loading={<p className={styles.loading}>Loading editor…</p>} options={{ readOnly, minimap: { enabled: false }, automaticLayout: true, wordWrap: "on", scrollBeyondLastLine: false, fontSize: 14, tabSize: 2, ariaLabel: `Project source ${currentFile.path}` }}/>
          {currentFile.role === "PRIVATE_GRADER" && <p className={styles.runtimeNote}>Hidden graders use JSON test specifications for the selected runtime. Executable test scripts are not run. Save and validate the project to check the grader format.</p>}
          {!readOnly && <div className={styles.saveBar}><span>{filesDirty ? "Unsaved file tree changes" : `Saved · SHA-256 ${currentFile.sha256.slice(0, 12) || "pending"}`}</span><button className={styles.primaryButton} disabled={busy || !filesDirty} onClick={saveFiles}>Save all files</button></div>}
        </> : <div className={styles.emptyEditor}><h2>No file selected</h2><p>Add project files to create the candidate workspace.</p></div>}
      </div>
    </section>
    {validation && <section className={styles.resultPanel}><h2>{validation.valid ? "Saved revision is structurally valid" : "Validation found required changes"} · revision {validation.revision}</h2>{validation.errors.length > 0 && <ul className={styles.validationErrors}>{validation.errors.map(value => <li key={value}>{value}</li>)}</ul>}{validation.warnings.length > 0 && <ul className={styles.validationWarnings}>{validation.warnings.map(value => <li key={value}>{value}</li>)}</ul>}<p>This checks manifest completeness only. It does not run build or tests.</p></section>}
    {preview && <section className={styles.resultPanel}><h2>Candidate preview · revision {preview.revision}</h2><p>{preview.description}</p><div className={styles.previewFiles}>{preview.files.map(file => <details key={file.path}><summary>{file.path} · {roleNames[file.role]}</summary><pre>{file.content}</pre></details>)}</div><p>Private grader, reference and runtime files are excluded by the server.</p></section>}
  </div>;
}
