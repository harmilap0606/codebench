"use client";

import { useMemo, useState, type FormEvent } from "react";
import { PROJECT_RUNTIME_PROFILES } from "@/lib/project-assessments/runtime-profiles";
import { useVoiceBrief, VOICE_BRIEF_LANGUAGES } from "@/lib/ai/use-voice-brief";
import {
  PROJECT_TEMPLATES,
  type PreviewProjectDraft,
  type PreviewProjectFile,
  type PreviewProjectFileRole,
} from "@/lib/ui/preview-draft-store";
import styles from "@/components/project-assessments/project-assessments.module.css";

const ROLE_LABELS: Record<PreviewProjectFileRole, string> = {
  CANDIDATE: "Candidate file",
  VISIBLE_TEST: "Visible test",
  PRIVATE_GRADER: "Private grader",
  REFERENCE: "Reference solution",
  RUNTIME: "Runtime asset",
};

export type MultiFileDraftContext = {
  title: string;
  state: "DRAFT" | "PUBLISHED";
  targetMarks: number;
  currentDraftMarks: number;
  desiredMultiFile: number;
  onAttachOrUpdate: (
    projectId: string,
    marks: number,
  ) => { ok: boolean; error?: string; message?: string };
  onDetach: (projectId: string) => void;
};

export default function MultiFileProjectPreview({
  onNavigate,
  projects,
  onProjectsChange,
  activeProjectId,
  onSelectProjectId,
  draftContext,
}: {
  onNavigate: (href: string) => boolean;
  projects: PreviewProjectDraft[];
  onProjectsChange: (
    updater: (prev: PreviewProjectDraft[]) => PreviewProjectDraft[],
  ) => void;
  activeProjectId: string;
  onSelectProjectId: (id: string) => void;
  draftContext: MultiFileDraftContext;
}) {
  const [view, setView] = useState<"editor" | "list">("list");

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? projects[0],
    [projects, activeProjectId],
  );

  const attachedCount = useMemo(
    () => projects.filter((p) => p.attachedPosition !== null).length,
    [projects],
  );
  const remainingMarks = draftContext.targetMarks - draftContext.currentDraftMarks;

  const [selectedPath, setSelectedPath] = useState<string>(
    activeProject?.files[1]?.path ?? activeProject?.files[0]?.path ?? "",
  );
  const [templateId, setTemplateId] = useState<string>(PROJECT_TEMPLATES[0].id);
  const [addingFile, setAddingFile] = useState(false);
  const [newFilePath, setNewFilePath] = useState("");
  const [filesDirty, setFilesDirty] = useState(false);
  const [detailsDirty, setDetailsDirty] = useState(false);
  const [statusMessage, setStatusMessage] = useState(
    `Synced with "${draftContext.title}"`,
  );
  const [errorMessage, setErrorMessage] = useState("");
  const [showValidation, setShowValidation] = useState(false);
  const [showCandidatePreview, setShowCandidatePreview] = useState(false);
  const [briefText, setBriefText] = useState(
    "Build a Node.js Express order fulfillment microservice with idempotency keys, deterministic conflict handling, and visible + hidden tests.",
  );
  const [marksDraft, setMarksDraft] = useState<Record<string, string>>(() =>
    Object.fromEntries(projects.map((p) => [p.id, String(p.attachedMarks)])),
  );

  const voice = useVoiceBrief({
    text: briefText,
    onChangeText: setBriefText,
  });

  const sortedFiles = useMemo(
    () => (activeProject ? [...activeProject.files].sort((a, b) => a.path.localeCompare(b.path)) : []),
    [activeProject],
  );
  const currentFile =
    activeProject?.files.find((f) => f.path === selectedPath) ??
    activeProject?.files[0] ??
    null;

  function updateActiveProject(
    updater: (draft: PreviewProjectDraft) => PreviewProjectDraft,
  ) {
    if (!activeProject) return;
    onProjectsChange((prev) =>
      prev.map((item) => (item.id === activeProject.id ? updater(item) : item)),
    );
  }

  function handleSelectProject(project: PreviewProjectDraft) {
    onSelectProjectId(project.id);
    setSelectedPath(project.files[1]?.path ?? project.files[0]?.path ?? "");
    setFilesDirty(false);
    setDetailsDirty(false);
    setShowValidation(false);
    setShowCandidatePreview(false);
    setErrorMessage("");
    setStatusMessage(`Loaded "${project.title}" · revision ${project.revision}`);
    setView("editor");
  }

  function handleCreateProject() {
    const nextId = `proj-${Date.now().toString().slice(-4)}`;
    const defaultMarks =
      remainingMarks > 0 ? Math.min(20, remainingMarks) : 20;
    const autoAttach =
      draftContext.state === "DRAFT" &&
      attachedCount < draftContext.desiredMultiFile &&
      remainingMarks > 0;
    const created: PreviewProjectDraft = {
      id: nextId,
      title: `Multi-file Service Task ${projects.length + 1}`,
      description:
        "Complete the required behavior across the provided project files and satisfy both visible and private grader checks.",
      difficulty: "INTERMEDIATE",
      durationMinutes: 45,
      runtimeProfileId: "node20-express5-v1",
      revision: 1,
      state: "DRAFT",
      attachedPosition: autoAttach ? 4 + attachedCount : null,
      attachedMarks: defaultMarks,
      commands: { install: "npm ci", build: "", run: "npm start", test: "npm test" },
      files: [
        {
          path: "src/index.js",
          role: "CANDIDATE",
          editable: true,
          content: `export function solve(input) {\n  return input;\n}\n`,
        },
        {
          path: "tests/visible.test.js",
          role: "VISIBLE_TEST",
          editable: false,
          content: `import assert from "node:assert/strict";\nimport { solve } from "../src/index.js";\nassert.equal(solve("ok"), "ok");\n`,
        },
        {
          path: "grader/hidden-spec.json",
          role: "PRIVATE_GRADER",
          editable: false,
          content: `{\n  "suite": "starter-hidden-v1",\n  "cases": [{ "name": "core-case", "weight": 100 }]\n}\n`,
        },
      ],
    };
    onProjectsChange((prev) => [created, ...prev]);
    setMarksDraft((prev) => ({ ...prev, [nextId]: String(defaultMarks) }));
    onSelectProjectId(nextId);
    setSelectedPath(created.files[0].path);
    setFilesDirty(false);
    setDetailsDirty(false);
    setShowValidation(false);
    setShowCandidatePreview(false);
    setView("editor");

    if (autoAttach) {
      setErrorMessage("");
      setStatusMessage(
        `Created and attached "${created.title}" (${defaultMarks} pts) to "${draftContext.title}". It now appears under Saved questions.`,
      );
    } else if (draftContext.desiredMultiFile <= attachedCount) {
      setErrorMessage("");
      setStatusMessage(
        `Created "${created.title}". Increase Desired Multi-file in Draft Editor → Edit settings, then click Add to assessment.`,
      );
    } else {
      setErrorMessage(
        `Created "${created.title}", but remaining marks budget is ${remainingMarks} pts. Lower another question's marks or raise Target marks to attach it.`,
      );
    }
  }

  function handleAttachOrUpdate(projectId: string) {
    const raw = marksDraft[projectId];
    const parsedMarks = Number(raw);
    const result = draftContext.onAttachOrUpdate(projectId, parsedMarks);
    if (!result.ok) {
      setErrorMessage(result.error ?? "Unable to attach project to draft.");
      return;
    }
    setErrorMessage("");
    setStatusMessage(result.message ?? "Updated assessment attachment.");
  }

  function handleDetach(projectId: string) {
    draftContext.onDetach(projectId);
    setErrorMessage("");
    setStatusMessage("Detached multi-file project from draft.");
  }

  function handleLoadTemplate() {
    const tpl = PROJECT_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl || !activeProject) return;
    updateActiveProject((curr) => ({
      ...curr,
      ...tpl.draft,
      files: tpl.draft.files.map((f) => ({ ...f })),
      commands: { ...tpl.draft.commands },
      revision: curr.revision + 1,
    }));
    setSelectedPath(tpl.draft.files[1]?.path ?? tpl.draft.files[0]?.path ?? "");
    setFilesDirty(false);
    setDetailsDirty(false);
    setShowValidation(false);
    setShowCandidatePreview(false);
    setErrorMessage("");
    setStatusMessage(
      `Loaded template "${tpl.label}" · revision ${activeProject.revision + 1}`,
    );
  }

  function handleExtractBrief() {
    if (!briefText.trim() || !activeProject) {
      setErrorMessage("Enter or speak a project brief first.");
      return;
    }
    const lower = briefText.toLowerCase();
    const detectedRuntime = lower.includes("python")
      ? "python312-package-v1"
      : lower.includes("react") || lower.includes("frontend")
        ? "node24-react-vite-v1"
        : "node20-express5-v1";
    const detectedDifficulty: PreviewProjectDraft["difficulty"] = lower.includes("easy")
      ? "EASY"
      : lower.includes("hard") || lower.includes("staff") || lower.includes("senior")
        ? "HARD"
        : "INTERMEDIATE";
    updateActiveProject((curr) => ({
      ...curr,
      description: briefText.trim(),
      runtimeProfileId: detectedRuntime,
      difficulty: detectedDifficulty,
    }));
    setDetailsDirty(true);
    setErrorMessage("");
    setStatusMessage(
      "Extracted brief into project details. Review fields and click Save details.",
    );
  }

  function handleGenerateFromBrief() {
    if (!briefText.trim() || !activeProject) {
      setErrorMessage("Enter or speak a project brief before generating.");
      return;
    }
    const lower = briefText.toLowerCase();
    const tpl = lower.includes("python")
      ? PROJECT_TEMPLATES[2]
      : lower.includes("react") || lower.includes("frontend")
        ? PROJECT_TEMPLATES[1]
        : PROJECT_TEMPLATES[0];
    updateActiveProject((curr) => ({
      ...curr,
      ...tpl.draft,
      description: briefText.trim(),
      files: tpl.draft.files.map((f) => ({ ...f })),
      commands: { ...tpl.draft.commands },
      revision: curr.revision + 1,
    }));
    setSelectedPath(tpl.draft.files[1]?.path ?? tpl.draft.files[0]?.path ?? "");
    setFilesDirty(false);
    setDetailsDirty(false);
    setErrorMessage("");
    setStatusMessage(
      `Generated "${tpl.draft.title}" (${tpl.draft.files.length} files) from your brief · revision ${activeProject.revision + 1}`,
    );
  }

  function handleSaveDetails(e: FormEvent) {
    e.preventDefault();
    if (!activeProject) return;
    updateActiveProject((curr) => ({ ...curr, revision: curr.revision + 1 }));
    setDetailsDirty(false);
    setShowValidation(false);
    setStatusMessage(`Project details saved · revision ${activeProject.revision + 1}`);
  }

  function handleSaveFiles() {
    if (!activeProject) return;
    updateActiveProject((curr) => ({ ...curr, revision: curr.revision + 1 }));
    setFilesDirty(false);
    setShowValidation(false);
    setStatusMessage(
      `File tree saved (${activeProject.files.length} files) · revision ${activeProject.revision + 1}`,
    );
  }

  function handleAddFile(e: FormEvent) {
    e.preventDefault();
    if (!activeProject) return;
    const cleaned = newFilePath.trim().replaceAll("\\", "/").replace(/^\/+/, "");
    if (!cleaned) {
      setErrorMessage("Enter a project-relative file path, e.g. src/middleware/auth.js.");
      return;
    }
    if (
      activeProject.files.some(
        (f) => f.path.toLowerCase() === cleaned.toLowerCase(),
      )
    ) {
      setErrorMessage(`A file already exists at "${cleaned}".`);
      return;
    }
    const created: PreviewProjectFile = {
      path: cleaned,
      role: "CANDIDATE",
      editable: true,
      content: `// ${cleaned}\n`,
    };
    updateActiveProject((curr) => ({ ...curr, files: [...curr.files, created] }));
    setSelectedPath(cleaned);
    setNewFilePath("");
    setAddingFile(false);
    setFilesDirty(true);
    setErrorMessage("");
    setShowValidation(false);
  }

  function handleDeleteFile(path: string) {
    if (!activeProject) return;
    if (activeProject.files.length <= 1) {
      setErrorMessage("A multi-file project must keep at least one file.");
      return;
    }
    const remaining = activeProject.files.filter((f) => f.path !== path);
    updateActiveProject((curr) => ({ ...curr, files: remaining }));
    if (selectedPath === path) {
      setSelectedPath(remaining[0]?.path ?? "");
    }
    setFilesDirty(true);
    setErrorMessage("");
    setShowValidation(false);
  }

  const validationErrors = useMemo(() => {
    if (!activeProject) return [];
    const errs: string[] = [];
    if (!activeProject.files.some((f) => f.role === "CANDIDATE")) {
      errs.push("At least one Candidate file is required.");
    }
    if (!activeProject.files.some((f) => f.role === "PRIVATE_GRADER")) {
      errs.push(
        "Add at least one Private grader specification file before publishing.",
      );
    }
    if (!activeProject.commands.test.trim()) {
      errs.push("A test command is required for project metadata.");
    }
    return errs;
  }, [activeProject]);

  const validationWarnings = useMemo(() => {
    if (!activeProject) return [];
    const warns: string[] = [];
    if (!activeProject.files.some((f) => f.role === "VISIBLE_TEST")) {
      warns.push(
        "No Visible test file included; candidates will not see public sample tests.",
      );
    }
    if (!activeProject.files.some((f) => f.role === "REFERENCE")) {
      warns.push(
        "No Reference solution file attached for automated validation dry-runs.",
      );
    }
    return warns;
  }, [activeProject]);

  const candidateVisibleFiles = useMemo(
    () =>
      sortedFiles.filter(
        (f) => f.role === "CANDIDATE" || f.role === "VISIBLE_TEST",
      ),
    [sortedFiles],
  );

  if (view === "list" || !activeProject) {
    return (
      <div className={styles.page}>
        <div className={styles.topNavRow}>
          <button
            type="button"
            className={styles.back}
            onClick={() => onNavigate("/recruiter/assessments/asmt-1")}
          >
            ← Back to Draft Editor
          </button>
          <span className={styles.statusLine}>
            Multi-file attached: {attachedCount}/{draftContext.desiredMultiFile} · Draft marks:{" "}
            {draftContext.currentDraftMarks}/{draftContext.targetMarks} pts (Remaining:{" "}
            {remainingMarks} pts)
          </span>
        </div>

        <header className={styles.pageHeader}>
          <div>
            <p className={styles.eyebrow}>{draftContext.title}</p>
            <h1>Multi-file project questions</h1>
          </div>
          {activeProject && (
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={() => setView("editor")}
            >
              Open active project editor →
            </button>
          )}
        </header>

        {errorMessage && (
          <p className={styles.error} role="alert">
            {errorMessage}
          </p>
        )}
        {statusMessage && (
          <div className={styles.statusLine} aria-live="polite">
            {statusMessage}
          </div>
        )}

        <section className={styles.listPanel}>
          <div className={styles.listToolbar}>
            <div>
              <h2>Multi-file projects ({projects.length})</h2>
              <p>
                Attach projects below to include them in Draft Editor &rarr; Saved questions.
              </p>
            </div>
            <button
              type="button"
              className={styles.primaryButton}
              disabled={draftContext.state === "PUBLISHED"}
              onClick={handleCreateProject}
            >
              + New project question
            </button>
          </div>

          <div className={styles.projectRows}>
            {projects.map((project) => {
              const isAttached = project.attachedPosition !== null;
              return (
                <div className={styles.projectEntry} key={project.id}>
                  <button
                    type="button"
                    className={styles.projectRow}
                    onClick={() => handleSelectProject(project)}
                  >
                    <span className={styles.projectIcon} aria-hidden="true">
                      ⌘
                    </span>
                    <span className={styles.projectInfo}>
                      <strong>{project.title}</strong>
                      <small>
                        {project.files.length} files · {project.difficulty.toLowerCase()} ·{" "}
                        {project.durationMinutes} min · {project.runtimeProfileId}
                      </small>
                    </span>
                    <span className={styles.projectState}>
                      {isAttached
                        ? `Attached to draft · ${project.attachedMarks} pts`
                        : `${project.state} · r${project.revision}`}
                    </span>
                    <span aria-hidden="true">→</span>
                  </button>

                  <div className={styles.projectAttach}>
                    <label>
                      Marks
                      <input
                        aria-label={`Marks for ${project.title}`}
                        type="number"
                        min={1}
                        max={draftContext.targetMarks}
                        disabled={draftContext.state === "PUBLISHED"}
                        value={marksDraft[project.id] ?? String(project.attachedMarks)}
                        onChange={(e) =>
                          setMarksDraft((prev) => ({
                            ...prev,
                            [project.id]: e.target.value,
                          }))
                        }
                      />
                    </label>
                    <button
                      type="button"
                      className={isAttached ? styles.secondaryButton : styles.primaryButton}
                      disabled={draftContext.state === "PUBLISHED"}
                      onClick={() => handleAttachOrUpdate(project.id)}
                    >
                      {isAttached ? "Update marks" : "Add to assessment"}
                    </button>
                    {isAttached && (
                      <button
                        type="button"
                        className={styles.secondaryButton}
                        disabled={draftContext.state === "PUBLISHED"}
                        onClick={() => handleDetach(project.id)}
                      >
                        Detach
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    );
  }

  const isAttached = activeProject.attachedPosition !== null;

  return (
    <div className={styles.editorPage}>
      <div className={styles.topNavRow}>
        <button
          type="button"
          className={styles.back}
          onClick={() => setView("list")}
        >
          ← All multi-file projects ({projects.length})
        </button>
        <span className={styles.statusLine}>
          Multi-file: {attachedCount}/{draftContext.desiredMultiFile} · Draft marks:{" "}
          {draftContext.currentDraftMarks}/{draftContext.targetMarks} pts
        </span>
        <button
          type="button"
          className={styles.back}
          onClick={() => onNavigate("/recruiter/assessments/asmt-1")}
        >
          Back to Draft Editor →
        </button>
      </div>

      <header className={styles.editorHeader}>
        <div>
          <p className={styles.eyebrow}>
            {activeProject.state} · revision {activeProject.revision} ·{" "}
            {isAttached
              ? `attached to draft (${activeProject.attachedMarks} pts)`
              : "not attached to draft"}
          </p>
          <h1>{activeProject.title}</h1>
        </div>

        <div className={styles.headerActions}>
          <input
            aria-label="Project marks in assessment"
            type="number"
            min={1}
            max={draftContext.targetMarks}
            style={{ width: 82 }}
            disabled={draftContext.state === "PUBLISHED"}
            value={marksDraft[activeProject.id] ?? String(activeProject.attachedMarks)}
            onChange={(e) =>
              setMarksDraft((prev) => ({
                ...prev,
                [activeProject.id]: e.target.value,
              }))
            }
          />
          <button
            type="button"
            className={isAttached ? styles.secondaryButton : styles.primaryButton}
            disabled={draftContext.state === "PUBLISHED"}
            onClick={() => handleAttachOrUpdate(activeProject.id)}
          >
            {isAttached ? "Update draft marks" : "Add to assessment"}
          </button>
          {isAttached && (
            <button
              type="button"
              className={styles.secondaryButton}
              disabled={draftContext.state === "PUBLISHED"}
              onClick={() => handleDetach(activeProject.id)}
            >
              Detach
            </button>
          )}
          <select
            aria-label="Project template"
            value={templateId}
            onChange={(e) => setTemplateId(e.target.value)}
          >
            {PROJECT_TEMPLATES.map((tpl) => (
              <option key={tpl.id} value={tpl.id}>
                {tpl.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={handleLoadTemplate}
          >
            Load template
          </button>
          <button
            type="button"
            className={styles.secondaryButton}
            disabled={filesDirty || detailsDirty}
            onClick={() => {
              setShowValidation(true);
              setShowCandidatePreview(false);
              setStatusMessage(`Validated saved revision ${activeProject.revision}`);
            }}
          >
            Validate revision
          </button>
          <button
            type="button"
            className={styles.secondaryButton}
            disabled={filesDirty || detailsDirty}
            onClick={() => {
              setShowCandidatePreview((prev) => !prev);
              setShowValidation(false);
            }}
          >
            {showCandidatePreview ? "Hide candidate preview" : "Candidate preview"}
          </button>
        </div>
      </header>

      <div className={styles.statusLine} aria-live="polite">
        {filesDirty || detailsDirty
          ? "Unsaved changes — click Save below"
          : statusMessage}
      </div>

      {errorMessage && (
        <p className={styles.error} role="alert">
          {errorMessage}
        </p>
      )}
      {voice.voiceError && (
        <p className={styles.error} role="alert">
          {voice.voiceError}
        </p>
      )}

      <section className={styles.detailsPanel} aria-label="Project brief assistant">
        <div className={styles.sectionTitle}>
          <div>
            <h2>Project brief assistant (AI &amp; Voice)</h2>
            <p>
              Speak or type your project requirements to extract editable details or generate a
              starter multi-file repository.
            </p>
          </div>
          <div className={styles.headerActions}>
            <select
              aria-label="Project brief voice language"
              value={voice.voiceLanguage}
              disabled={voice.listening}
              onChange={(e) => voice.setVoiceLanguage(e.target.value)}
            >
              {VOICE_BRIEF_LANGUAGES.map(([locale, label]) => (
                <option key={locale} value={locale}>
                  {label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className={voice.listening ? styles.primaryButton : styles.secondaryButton}
              onClick={voice.toggleVoiceInput}
            >
              {voice.listening ? "⏹ Stop speaking" : "🎙 Speak brief"}
            </button>
          </div>
        </div>
        <label>
          Project brief
          <textarea
            rows={3}
            value={briefText}
            disabled={voice.listening}
            onChange={(e) => setBriefText(e.target.value)}
            placeholder="Describe the role, project architecture, runtime stack, and test expectations…"
          />
        </label>
        {voice.listening && (
          <p className={styles.runtimeNote} aria-live="polite">
            Listening… {voice.interimTranscript || "Speak your project brief clearly."}
          </p>
        )}
        <div className={styles.saveBar}>
          <span>Voice dictation uses browser speech recognition (Chrome/Edge) or direct typing.</span>
          <div className={styles.headerActions}>
            <button
              type="button"
              className={styles.secondaryButton}
              disabled={voice.listening || !briefText.trim()}
              onClick={handleExtractBrief}
            >
              Extract details with AI
            </button>
            <button
              type="button"
              className={styles.primaryButton}
              disabled={voice.listening || !briefText.trim()}
              onClick={handleGenerateFromBrief}
            >
              Generate project
            </button>
          </div>
        </div>
      </section>

      <form className={styles.detailsPanel} onSubmit={handleSaveDetails}>
        <div className={styles.sectionTitle}>
          <div>
            <h2>Question details &amp; runtime profile</h2>
            <p>Set candidate instructions, target runtime container, and execution commands.</p>
          </div>
          <button
            type="submit"
            className={styles.secondaryButton}
            disabled={!detailsDirty}
          >
            Save details
          </button>
        </div>

        <div className={styles.detailsGrid}>
          <label>
            Title
            <input
              maxLength={160}
              value={activeProject.title}
              onChange={(e) => {
                updateActiveProject((curr) => ({ ...curr, title: e.target.value }));
                setDetailsDirty(true);
              }}
            />
          </label>
          <label>
            Difficulty
            <select
              value={activeProject.difficulty}
              onChange={(e) => {
                updateActiveProject((curr) => ({
                  ...curr,
                  difficulty: e.target.value as PreviewProjectDraft["difficulty"],
                }));
                setDetailsDirty(true);
              }}
            >
              <option value="EASY">EASY</option>
              <option value="INTERMEDIATE">INTERMEDIATE</option>
              <option value="HARD">HARD</option>
            </select>
          </label>
          <label>
            Duration (minutes)
            <input
              type="number"
              min={10}
              max={480}
              value={activeProject.durationMinutes}
              onChange={(e) => {
                updateActiveProject((curr) => ({
                  ...curr,
                  durationMinutes: Number(e.target.value) || 45,
                }));
                setDetailsDirty(true);
              }}
            />
          </label>
          <label>
            Runtime profile
            <select
              value={activeProject.runtimeProfileId}
              onChange={(e) => {
                updateActiveProject((curr) => ({
                  ...curr,
                  runtimeProfileId: e.target.value,
                }));
                setDetailsDirty(true);
              }}
            >
              {PROJECT_RUNTIME_PROFILES.map((profile) => (
                <option key={profile.id} value={profile.id}>
                  {profile.label}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.fullWidth}>
            Candidate instructions
            <textarea
              rows={3}
              value={activeProject.description}
              onChange={(e) => {
                updateActiveProject((curr) => ({
                  ...curr,
                  description: e.target.value,
                }));
                setDetailsDirty(true);
              }}
            />
          </label>
        </div>

        <div className={styles.commandsGrid}>
          <label>
            Install command
            <input
              placeholder="npm ci"
              value={activeProject.commands.install}
              onChange={(e) => {
                updateActiveProject((curr) => ({
                  ...curr,
                  commands: { ...curr.commands, install: e.target.value },
                }));
                setDetailsDirty(true);
              }}
            />
          </label>
          <label>
            Build command
            <input
              placeholder="Optional"
              value={activeProject.commands.build}
              onChange={(e) => {
                updateActiveProject((curr) => ({
                  ...curr,
                  commands: { ...curr.commands, build: e.target.value },
                }));
                setDetailsDirty(true);
              }}
            />
          </label>
          <label>
            Run command
            <input
              value={activeProject.commands.run}
              onChange={(e) => {
                updateActiveProject((curr) => ({
                  ...curr,
                  commands: { ...curr.commands, run: e.target.value },
                }));
                setDetailsDirty(true);
              }}
            />
          </label>
          <label>
            Test command
            <input
              value={activeProject.commands.test}
              onChange={(e) => {
                updateActiveProject((curr) => ({
                  ...curr,
                  commands: { ...curr.commands, test: e.target.value },
                }));
                setDetailsDirty(true);
              }}
            />
          </label>
        </div>
      </form>

      <section className={styles.workspace} aria-label="Multi-file project workspace">
        <aside className={styles.fileSidebar}>
          <div className={styles.fileHeader}>
            <div>
              <strong>EXPLORER</strong>
              <small>{activeProject.files.length} files</small>
            </div>
            <button
              type="button"
              title="Add file"
              aria-label="Add file"
              onClick={() => {
                setAddingFile((prev) => !prev);
                setErrorMessage("");
              }}
            >
              +
            </button>
          </div>

          {addingFile && (
            <form className={styles.addFileForm} onSubmit={handleAddFile}>
              <input
                aria-label="New file path"
                placeholder="src/utils/cache.js"
                value={newFilePath}
                onChange={(e) => setNewFilePath(e.target.value)}
                autoFocus
              />
              <button type="submit">Add</button>
            </form>
          )}

          <div className={styles.fileTree}>
            {sortedFiles.map((file) => (
              <div
                key={file.path}
                className={`${styles.fileRow} ${
                  currentFile?.path === file.path ? styles.fileSelected : ""
                }`}
              >
                <button type="button" onClick={() => setSelectedPath(file.path)}>
                  <span>{file.path}</span>
                  <span className={styles.fileRoleBadge}>{ROLE_LABELS[file.role]}</span>
                </button>
                <button
                  type="button"
                  className={styles.fileMenu}
                  aria-label={`Remove ${file.path}`}
                  title={`Remove ${file.path}`}
                  onClick={() => handleDeleteFile(file.path)}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        </aside>

        <div className={styles.editorSurface}>
          {currentFile ? (
            <>
              <div className={styles.fileTabs}>
                <span>{currentFile.path}</span>
                <div>
                  <label>
                    Visibility
                    <select
                      aria-label="File visibility role"
                      value={currentFile.role}
                      onChange={(e) => {
                        const nextRole = e.target.value as PreviewProjectFileRole;
                        updateActiveProject((curr) => ({
                          ...curr,
                          files: curr.files.map((f) =>
                            f.path === currentFile.path
                              ? {
                                  ...f,
                                  role: nextRole,
                                  editable: nextRole === "CANDIDATE" ? f.editable : false,
                                }
                              : f,
                          ),
                        }));
                        setFilesDirty(true);
                      }}
                    >
                      {(
                        Object.entries(ROLE_LABELS) as [PreviewProjectFileRole, string][]
                      ).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className={styles.editableToggle}>
                    <input
                      type="checkbox"
                      checked={currentFile.editable}
                      disabled={currentFile.role !== "CANDIDATE"}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        updateActiveProject((curr) => ({
                          ...curr,
                          files: curr.files.map((f) =>
                            f.path === currentFile.path ? { ...f, editable: checked } : f,
                          ),
                        }));
                        setFilesDirty(true);
                      }}
                    />
                    Candidate can edit
                  </label>
                </div>
              </div>

              <textarea
                aria-label={`Project source ${currentFile.path}`}
                className={styles.codeTextarea}
                value={currentFile.content}
                onChange={(e) => {
                  const content = e.target.value;
                  updateActiveProject((curr) => ({
                    ...curr,
                    files: curr.files.map((f) =>
                      f.path === currentFile.path ? { ...f, content } : f,
                    ),
                  }));
                  setFilesDirty(true);
                }}
                spellCheck={false}
              />

              <div className={styles.saveBar}>
                <span>
                  {filesDirty
                    ? "Unsaved file tree changes"
                    : `Saved · ${currentFile.content.length} bytes · ${ROLE_LABELS[currentFile.role]}`}
                </span>
                <button
                  type="button"
                  className={styles.primaryButton}
                  disabled={!filesDirty}
                  onClick={handleSaveFiles}
                >
                  Save all files
                </button>
              </div>
            </>
          ) : (
            <div className={styles.emptyEditor}>
              <h2>No file selected</h2>
              <p>Add project files to create the candidate workspace.</p>
            </div>
          )}
        </div>
      </section>

      {showValidation && (
        <section className={styles.resultPanel} aria-live="polite">
          <h2>
            {validationErrors.length === 0
              ? "Saved revision is structurally valid"
              : "Validation found required changes"}{" "}
            · revision {activeProject.revision}
          </h2>
          {validationErrors.length > 0 && (
            <ul className={styles.validationErrors}>
              {validationErrors.map((err) => (
                <li key={err}>{err}</li>
              ))}
            </ul>
          )}
          {validationWarnings.length > 0 && (
            <ul className={styles.validationWarnings}>
              {validationWarnings.map((warn) => (
                <li key={warn}>{warn}</li>
              ))}
            </ul>
          )}
          <p>
            Checked {activeProject.files.length} files ({candidateVisibleFiles.length} visible to
            candidates, {activeProject.files.length - candidateVisibleFiles.length} private grader /
            reference files excluded from candidate bundle).
          </p>
        </section>
      )}

      {showCandidatePreview && (
        <section className={styles.resultPanel} aria-live="polite">
          <h2>Candidate preview · revision {activeProject.revision}</h2>
          <p>{activeProject.description}</p>
          <div className={styles.previewFiles}>
            {candidateVisibleFiles.map((file) => (
              <details key={file.path}>
                <summary>
                  {file.path} · {ROLE_LABELS[file.role]} ·{" "}
                  {file.editable ? "editable" : "read-only"}
                </summary>
                <pre>{file.content}</pre>
              </details>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
