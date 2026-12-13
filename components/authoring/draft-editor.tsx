"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { canAddQuestion, candidatePreview, type DraftDTO, type DraftItem } from "@/lib/authoring/types";
import RecruiterInvitations from "../invitations/recruiter-invitations";
import ValidationPanel from "./validation-panel";
import SettingsForm from "./settings-form";
import QuestionForm from "./question-form";
import AiBriefForm from "./ai-brief-form";
import styles from "./authoring.module.css";

type PreviewResult = {
  revision: number;
  publishable: boolean;
  warnings: string[];
  preview: ReturnType<typeof candidatePreview>;
};

function PreviewQuestionContent({
  question,
}: {
  question: ReturnType<typeof candidatePreview>["questions"][number];
}) {
  if ("options" in question) {
    return (
      <ol type="A">
        {question.options.map((option) => (
          <li key={option.key}>{option.text}</li>
        ))}
      </ol>
    );
  }
  if ("files" in question) {
    return (
      <div className={styles.previewFiles}>
        <p>{question.marks} marks · multi-file project</p>
        {question.files.map((file) => (
          <details key={file.path}>
            <summary>
              {file.path} · {file.role === "VISIBLE_TEST" ? "visible test" : "candidate file"}
            </summary>
            <pre>{file.content}</pre>
          </details>
        ))}
      </div>
    );
  }
  return (
    <>
      {"inputFormat" in question && (
        <>
          <h4>Input</h4>
          <pre className={styles.pre}>{question.inputFormat}</pre>
          <h4>Output</h4>
          <pre className={styles.pre}>{question.outputFormat}</pre>
          <h4>Constraints</h4>
          <pre className={styles.pre}>{question.constraints}</pre>
          {question.samples?.map((sample, index) => (
            <div key={index}>
              <h4>Sample {index + 1}</h4>
              <pre className={styles.pre}>{`Input:\n${sample.input}\nOutput:\n${sample.expectedOutput}`}</pre>
              <p>{sample.explanation}</p>
            </div>
          ))}
        </>
      )}
    </>
  );
}

type GenerationJobStatus = "QUEUED" | "RUNNING" | "NEEDS_REVIEW" | "COMPLETED" | "FAILED";

export default function DraftEditor({
  initial,
  isAdmin = false,
}: {
  initial: DraftDTO;
  isAdmin?: boolean;
}) {
  const [draft, setDraft] = useState(initial);
  const [mode, setMode] = useState<"overview" | "settings" | "MCQ" | "CODING" | "preview" | "ai-brief">("overview");
  const [editing, setEditing] = useState<DraftItem>();
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [reviewError, setReviewError] = useState("");
  const [preview, setPreview] = useState<PreviewResult>();
  const [openPreviewIds, setOpenPreviewIds] = useState<Record<string, boolean>>({});
  const aiBriefRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!dirty) return;
    const guard = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty]);

  useEffect(() => {
    if (mode === "ai-brief") aiBriefRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [mode]);

  function switchMode(next: typeof mode, item?: DraftItem) {
    if (dirty && !confirm("Discard unsaved form changes?")) return false;
    setDirty(false);
    setEditing(item);
    setMode(next);
    setError("");
    setMessage("");
    return true;
  }

  function saved(next: DraftDTO) {
    setDraft(next);
    setDirty(false);
    setMode("overview");
    setEditing(undefined);
    setPreview(undefined);
    setMessage(`Saved to PostgreSQL · revision ${next.revision}`);
  }

  function generated(next: DraftDTO) {
    setDraft(next);
    setDirty(false);
    setMode("overview");
    setEditing(undefined);
    setPreview(undefined);
    setMessage("Complete AI assessment generated. Review every setting and question before validating.");
  }

  function generationJobChanged(job: {
    id: string;
    status: GenerationJobStatus;
    progress: number;
    retryAvailable?: boolean;
    error?: string | null;
  }) {
    setDraft((current) => ({
      ...current,
      aiGenerationJob:
        job.status === "QUEUED" || job.status === "RUNNING" || job.status === "FAILED"
          ? {
              id: job.id,
              status: job.status,
              progress: job.progress,
              retryAvailable: job.retryAvailable ?? false,
              error: job.error,
            }
          : null,
    }));
  }

  const generationActive =
    draft.aiGenerationJob?.status === "QUEUED" || draft.aiGenerationJob?.status === "RUNNING";

  async function restartGeneration() {
    const job = draft.aiGenerationJob;
    if (!job || !job.retryAvailable || busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/ai/generation-jobs/${job.id}`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to restart assessment generation.");
      generationJobChanged(data);
      setMessage("Generation restarted with the saved brief.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to restart assessment generation.");
    } finally {
      setBusy(false);
    }
  }

  async function reviewGenerated() {
    if (!draft.aiReviewJobId) return;
    setBusy(true);
    setError("");
    setReviewError("");
    try {
      const response = await fetch(`/api/ai/generation-jobs/${draft.aiReviewJobId}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revision: draft.revision }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to mark the generated assessment reviewed.");
      saved(data.draft);
      setMessage("AI-generated content marked reviewed. Validate this exact revision before publishing.");
    } catch (e) {
      setReviewError(e instanceof Error ? e.message : "Connection failed.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(item: DraftItem) {
    if (!confirm(`Remove “${item.question.title}” from this draft?`)) return;
    if (!switchMode("overview")) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/assessment-versions/${draft.id}/questions/${item.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revision: draft.revision }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to remove question.");
      saved(data.draft);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Connection failed.");
    } finally {
      setBusy(false);
    }
  }

  async function loadPreview() {
    if (!switchMode("preview")) return;
    setBusy(true);
    setPreview(undefined);
    try {
      const response = await fetch(`/api/assessment-versions/${draft.id}/preview`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Preview unavailable.");
      setPreview(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Connection failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      onClickCapture={(event) => {
        const anchor = (event.target as Element).closest?.("a");
        if (anchor && dirty && !confirm("Leave and discard unsaved form changes?")) event.preventDefault();
      }}
    >
      <header className={styles.heading}>
        <div className={styles.headingMain}>
          <div className={styles.headingTopRow}>
            <span className={`${styles.badge} ${draft.state === "PUBLISHED" ? styles.badgePublished : ""}`}>
              {draft.state} · version {draft.version} · revision {draft.revision}
            </span>
            <p className={styles.headingMeta}>
              {draft.items.length} {draft.items.length === 1 ? "question" : "questions"} · {draft.settings.durationMinutes} min · {draft.totalMarks} total marks
            </p>
          </div>
          <h1>{draft.settings.title}</h1>
        </div>
        <span aria-live="polite" className={`${styles.headingStatus} ${dirty ? "" : styles.headingStatusSaved}`}>
          {dirty ? "Unsaved form changes — click Save below" : message || "Saved in database"}
        </span>
      </header>

      <div className={styles.toolbar} role="toolbar" aria-label="Draft editor actions">
        <button
          className={`${styles.button} ${mode === "overview" ? styles.buttonActive : styles.secondary}`}
          disabled={busy}
          onClick={() => switchMode("overview")}
        >
          Questions ({draft.items.length})
        </button>
        <button
          className={`${styles.button} ${mode === "settings" ? styles.buttonActive : styles.secondary}`}
          disabled={busy || draft.state !== "DRAFT" || generationActive}
          onClick={() => switchMode("settings")}
        >
          Edit settings
        </button>
        {!isAdmin && (
          <>
            <button
              className={styles.button}
              disabled={
                busy ||
                draft.state !== "DRAFT" ||
                generationActive ||
                !canAddQuestion("MCQ", draft.items.map((item) => item.question.kind), draft.settings)
              }
              onClick={() => switchMode("MCQ")}
            >
              + Add MCQ
            </button>
            <button
              className={styles.button}
              disabled={
                busy ||
                draft.state !== "DRAFT" ||
                generationActive ||
                !canAddQuestion("CODING", draft.items.map((item) => item.question.kind), draft.settings)
              }
              onClick={() => switchMode("CODING")}
            >
              + Add coding question
            </button>
            <button
              className={`${styles.button} ${mode === "ai-brief" ? styles.buttonActive : styles.secondary}`}
              disabled={busy || draft.state !== "DRAFT"}
              onClick={() => switchMode("ai-brief")}
            >
              AI brief
            </button>
          </>
        )}
        <button
          className={`${styles.button} ${mode === "preview" ? styles.buttonActive : styles.secondary}`}
          disabled={busy}
          onClick={loadPreview}
        >
          Preview saved draft
        </button>
        <Link className={`${styles.button} ${styles.secondary}`} href={`/recruiter/assessments/${draft.id}/projects`}>
          Multi-file project questions
        </Link>
      </div>

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      <div className={styles.studioLayout}>
        <div className={styles.studioMain}>
          {mode === "overview" && (
            <section className={styles.panel}>
              <h2>Saved questions</h2>
              {!draft.items.length && !draft.projectItems?.length ? (
                <p>
                  {isAdmin
                    ? "This draft has no questions yet. A recruiter needs to add them."
                    : "Add an MCQ, coding question, or multi-file project."}
                </p>
              ) : (
                <div className={styles.questionList}>
                  {draft.items.map((item) => (
                    <article className={styles.row} key={item.id}>
                      <div className={styles.questionInfo}>
                        <strong className={styles.questionTitle}>
                          {item.position}. {item.question.title}
                        </strong>
                        <p className={styles.questionMeta}>
                          {item.question.kind} · {item.question.topic} · {item.question.marks} marks
                        </p>
                      </div>
                      <div className={styles.actions}>
                        <button
                          className={`${styles.button} ${styles.secondary}`}
                          disabled={busy || draft.state !== "DRAFT" || generationActive}
                          onClick={() => switchMode(item.question.kind, item)}
                        >
                          Edit
                        </button>
                        <button
                          className={`${styles.button} ${styles.secondary} ${styles.danger}`}
                          disabled={busy || draft.state !== "DRAFT" || generationActive}
                          onClick={() => remove(item)}
                        >
                          Remove
                        </button>
                      </div>
                    </article>
                  ))}
                  {draft.projectItems?.map((item) => (
                    <article className={styles.row} key={item.id}>
                      <div className={styles.questionInfo}>
                        <strong className={styles.questionTitle}>
                          {item.position}. {item.project.title}
                        </strong>
                        <p className={styles.questionMeta}>
                          MULTI-FILE PROJECT · {item.marks} marks · {item.project.runtimeProfileId}
                        </p>
                      </div>
                      <a
                        className={`${styles.button} ${styles.secondary}`}
                        href={`/recruiter/project-drafts/${item.project.id}`}
                      >
                        Edit project files
                      </a>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}

          {mode === "settings" && (
            <SettingsForm key={draft.revision} draft={draft} onSaved={saved} onDirty={() => setDirty(true)} />
          )}

          {mode === "ai-brief" && (
            <div ref={aiBriefRef}>
              <AiBriefForm
                versionId={draft.id}
                revision={draft.revision}
                canGenerate={
                  draft.state === "DRAFT" &&
                  draft.items.length === 0 &&
                  !draft.aiReviewJobId &&
                  !generationActive
                }
                initialJob={draft.aiGenerationJob ?? undefined}
                onGenerated={generated}
                onJobChange={generationJobChanged}
              />
            </div>
          )}

          {(mode === "MCQ" || mode === "CODING") && (
            <QuestionForm
              key={`${editing?.id ?? "new"}-${mode}-${draft.revision}`}
              draft={draft}
              item={editing}
              kind={mode}
              onSaved={saved}
              onDirty={() => setDirty(true)}
            />
          )}

          {mode === "preview" && (
            <section className={styles.panel}>
              <div className={styles.panelHeaderRow}>
                <div>
                  <h2>Candidate-safe draft preview</h2>
                  {preview && (
                    <span className={styles.small}>
                      {preview.preview.title} · {preview.preview.durationMinutes} min ·{" "}
                      {preview.preview.totalMarks} marks
                    </span>
                  )}
                </div>
                {preview && preview.preview.questions.length > 0 && (
                  <button
                    type="button"
                    className={`${styles.button} ${styles.secondary}`}
                    onClick={() => {
                      const anyClosed = preview.preview.questions.some(
                        (q) => !openPreviewIds[q.id],
                      );
                      if (anyClosed) {
                        const next: Record<string, boolean> = {};
                        for (const q of preview.preview.questions) next[q.id] = true;
                        setOpenPreviewIds(next);
                      } else {
                        setOpenPreviewIds({});
                      }
                    }}
                  >
                    {preview.preview.questions.some((q) => !openPreviewIds[q.id])
                      ? "Open all"
                      : "Close all"}
                  </button>
                )}
              </div>
              <p className={styles.small} style={{ margin: "0 0 12px" }}>
                Select a question to inspect what candidates will see. Answer keys, hidden coding
                tests, private grader files, and reference solutions are omitted.
              </p>
              {busy && <p>Loading saved preview…</p>}
              {preview && (
                <>
                  {preview.warnings.length > 0 && (
                    <ul>
                      {preview.warnings.map((w) => (
                        <li key={w}>{w}</li>
                      ))}
                    </ul>
                  )}
                  <div className={styles.savedList}>
                    {preview.preview.questions.map((q, index) => {
                      const isOpen = Boolean(openPreviewIds[q.id]);
                      const rowIndex = String(index + 1).padStart(2, "0");
                      const kindLabel =
                        "options" in q ? "MCQ" : "files" in q ? "Multi-file project" : "Coding";
                      return (
                        <article className={styles.savedRow} key={q.id}>
                          <div className={styles.previewRowTop}>
                            <span className={styles.savedIndex}>{rowIndex}</span>
                            <strong className={styles.savedTitle}>{q.title}</strong>
                            <div className={styles.previewRowRight}>
                              <span className={styles.previewMarksTag}>{q.marks} pts</span>
                              <button
                                type="button"
                                aria-expanded={isOpen}
                                className={styles.savedActionBtn}
                                onClick={() =>
                                  setOpenPreviewIds((prev) => ({
                                    ...prev,
                                    [q.id]: !prev[q.id],
                                  }))
                                }
                              >
                                {isOpen ? "Close" : "Open"}
                              </button>
                            </div>
                          </div>
                          <div className={styles.savedRowBottom}>
                            <p className={styles.savedMeta}>
                              <span className={styles.savedKindTag}>{kindLabel}</span>
                              {"options" in q && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{q.options.length} options</span>
                                </>
                              )}
                              {"files" in q && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{q.files.length} visible files</span>
                                </>
                              )}
                              {"samples" in q && q.samples && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    {q.samples.length}{" "}
                                    {q.samples.length === 1 ? "sample" : "samples"}
                                  </span>
                                </>
                              )}
                            </p>
                          </div>
                          {isOpen && (
                            <div className={styles.savedDetails}>
                              <pre className={styles.pre}>{q.statement}</pre>
                              <PreviewQuestionContent question={q} />
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </>
              )}
            </section>
          )}

          {draft.state === "PUBLISHED" && !isAdmin && <RecruiterInvitations versionId={draft.id} />}
        </div>

        <aside className={styles.studioRail} aria-label="Validation and publication controls">
          <ValidationPanel
            draft={draft}
            dirty={dirty}
            isAdmin={isAdmin}
            onEditQuestion={(itemId) => {
              const item = draft.items.find((candidate) => candidate.id === itemId);
              if (item) switchMode(item.question.kind, item);
            }}
            onPublished={(next) => {
              saved(next);
              setMessage("Published and frozen. Create a new draft version for further changes.");
            }}
          />

          {draft.aiReviewJobId && draft.state === "DRAFT" && !isAdmin && (
            <section className={styles.aiReviewPanel}>
              <div className={styles.aiReviewHead}>
                <h2 className={styles.aiReviewTitle}>Review AI-generated content</h2>
                <span className={styles.aiReviewChip}>Needs review</span>
              </div>
              <p className={styles.aiReviewText}>
                Review every assessment setting, answer key, coding solution, sample and hidden test. Mark it
                reviewed only after you have checked the saved content. The existing validation worker must still
                validate this exact revision before publication.
              </p>
              {dirty && (
                <p className={styles.aiReviewNotice}>
                  Save or discard your unsaved changes before marking this assessment reviewed.
                </p>
              )}
              {reviewError && (
                <p className={styles.aiReviewError} role="alert">
                  {reviewError}
                </p>
              )}
              <div className={styles.aiReviewActions}>
                <button
                  type="button"
                  className={styles.aiReviewButton}
                  disabled={busy || dirty}
                  onClick={reviewGenerated}
                >
                  {busy ? "Saving review…" : "I reviewed the generated assessment"}
                </button>
              </div>
            </section>
          )}

          {draft.aiGenerationJob && draft.state === "DRAFT" && (
            <section className={styles.notice} aria-live="polite">
              <p>
                AI assessment generation is {draft.aiGenerationJob.status.toLowerCase()}
                {draft.aiGenerationJob.status === "FAILED" ? "." : ` · ${draft.aiGenerationJob.progress}%`}
              </p>
              {draft.aiGenerationJob.status === "FAILED" && (
                <>
                  <p className={styles.error}>
                    {draft.aiGenerationJob.error ?? "Generation failed. The draft was not changed."}
                  </p>
                  {mode !== "ai-brief" && (
                    <button
                      type="button"
                      className={styles.button}
                      disabled={busy}
                      onClick={() => switchMode("ai-brief")}
                    >
                      Open brief to retry
                    </button>
                  )}
                </>
              )}
              <div className={styles.actions}>
                <button className={`${styles.button} ${styles.secondary}`} onClick={() => switchMode("ai-brief")}>
                  View generation progress
                </button>
                {draft.aiGenerationJob.status === "RUNNING" && (
                  <button
                    className={`${styles.button} ${styles.secondary}`}
                    disabled={busy || !draft.aiGenerationJob.retryAvailable}
                    onClick={restartGeneration}
                  >
                    Restart generation
                  </button>
                )}
              </div>
              {draft.aiGenerationJob.status === "RUNNING" && !draft.aiGenerationJob.retryAvailable && (
                <p className={styles.small}>
                  Restart becomes available if the worker stops reporting progress for 12 minutes.
                </p>
              )}
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
