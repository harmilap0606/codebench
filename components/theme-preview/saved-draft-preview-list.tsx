"use client";

import { useState } from "react";
import { assessmentLanguageCatalog } from "@/lib/assessment-languages";
import type {
  PreviewDraftState,
  PreviewProjectDraft,
} from "@/lib/ui/preview-draft-store";
import authoringStyles from "@/components/authoring/authoring.module.css";

function formatExecutionModeLabel(mode: string): string {
  if (mode === "FUNCTION") return "Function only";
  if (mode === "SQL") return "SQLite query";
  return "Complete stdin/stdout program";
}

export default function SavedDraftPreviewList({
  draft,
  attachedProjects,
  totalMarks,
}: {
  draft: PreviewDraftState;
  attachedProjects: PreviewProjectDraft[];
  totalMarks: number;
}) {
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({});

  const allItemIds = [
    ...draft.questions.map((q) => q.id),
    ...attachedProjects.map((p) => p.id),
  ];
  const anyClosed = allItemIds.some((id) => !openIds[id]);

  function toggleOne(id: string) {
    setOpenIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function toggleAll() {
    if (anyClosed) {
      const next: Record<string, boolean> = {};
      for (const id of allItemIds) next[id] = true;
      setOpenIds(next);
    } else {
      setOpenIds({});
    }
  }

  return (
    <section className={authoringStyles.panel}>
      <div className={authoringStyles.panelHeaderRow}>
        <div>
          <h2>Candidate-safe draft preview</h2>
          <span className={authoringStyles.small}>
            {draft.title} · {draft.duration} min · {totalMarks}/{draft.targetMarks} pts ·{" "}
            {draft.org}
          </span>
        </div>
        {allItemIds.length > 0 && (
          <button
            type="button"
            className={`${authoringStyles.button} ${authoringStyles.secondary}`}
            onClick={toggleAll}
          >
            {anyClosed ? "Open all" : "Close all"}
          </button>
        )}
      </div>

      <p className={authoringStyles.small} style={{ margin: "0 0 12px" }}>
        Select a question to inspect what candidates will see. Answer keys, private test harnesses,
        reference solutions, hidden scoring tests, and private grader files are omitted.
      </p>

      {allItemIds.length === 0 ? (
        <p className={authoringStyles.small}>No saved questions in this draft yet.</p>
      ) : (
        <div className={authoringStyles.savedList}>
          {draft.questions.map((q, idx) => {
            const isOpen = Boolean(openIds[q.id]);
            const rowIndex = String(idx + 1).padStart(2, "0");
            const sampleTests = (q.tests ?? []).filter((t) => t.visibility === "SAMPLE");
            const languages = q.languages ?? [];

            return (
              <article className={authoringStyles.savedRow} key={q.id}>
                <div className={authoringStyles.previewRowTop}>
                  <span className={authoringStyles.savedIndex}>{rowIndex}</span>
                  <strong className={authoringStyles.savedTitle}>{q.title}</strong>
                  <div className={authoringStyles.previewRowRight}>
                    <span className={authoringStyles.previewMarksTag}>{q.marks} pts</span>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      className={authoringStyles.savedActionBtn}
                      onClick={() => toggleOne(q.id)}
                    >
                      {isOpen ? "Close" : "Open"}
                    </button>
                  </div>
                </div>

                <div className={authoringStyles.savedRowBottom}>
                  <p className={authoringStyles.savedMeta}>
                    <span className={authoringStyles.savedKindTag}>{q.kind}</span>
                    <span aria-hidden="true">·</span>
                    <span>{q.topic}</span>
                    {q.kind === "MCQ" && q.options && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{q.options.length} options</span>
                      </>
                    )}
                    {q.kind === "CODING" && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          {languages.length || 1}{" "}
                          {(languages.length || 1) === 1 ? "language" : "languages"}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {sampleTests.length}{" "}
                          {sampleTests.length === 1 ? "sample" : "samples"}
                        </span>
                      </>
                    )}
                  </p>
                </div>

                {isOpen && (
                  <div className={authoringStyles.savedDetails}>
                    <div className={authoringStyles.previewDetailBlock}>
                      <span className={authoringStyles.previewDetailLabel}>Statement</span>
                      <pre className={authoringStyles.pre}>{q.statement}</pre>
                    </div>

                    {q.kind === "MCQ" && q.options && (
                      <div className={authoringStyles.previewDetailBlock}>
                        <span className={authoringStyles.previewDetailLabel}>Answer choices</span>
                        <ol type="A" className={authoringStyles.previewOptionsList}>
                          {q.options.map((opt, optIdx) => (
                            <li key={optIdx}>{opt}</li>
                          ))}
                        </ol>
                      </div>
                    )}

                    {q.kind === "CODING" && (
                      <>
                        {q.inputFormat && (
                          <div className={authoringStyles.previewDetailBlock}>
                            <span className={authoringStyles.previewDetailLabel}>Input format</span>
                            <pre className={authoringStyles.pre}>{q.inputFormat}</pre>
                          </div>
                        )}
                        {q.outputFormat && (
                          <div className={authoringStyles.previewDetailBlock}>
                            <span className={authoringStyles.previewDetailLabel}>Output format</span>
                            <pre className={authoringStyles.pre}>{q.outputFormat}</pre>
                          </div>
                        )}
                        {q.constraints && (
                          <div className={authoringStyles.previewDetailBlock}>
                            <span className={authoringStyles.previewDetailLabel}>Constraints</span>
                            <pre className={authoringStyles.pre}>{q.constraints}</pre>
                          </div>
                        )}

                        <p className={authoringStyles.small} style={{ margin: 0 }}>
                          Limits: CPU {q.cpuTimeMs ?? 2000} ms · Wall {q.wallTimeMs ?? 5000} ms ·
                          Memory {q.memoryKb ?? 128000} KB
                        </p>

                        {languages.length > 0 && (
                          <div className={authoringStyles.previewDetailBlock}>
                            <span className={authoringStyles.previewDetailLabel}>
                              Candidate starter code
                            </span>
                            {languages.map((lang) => (
                              <div
                                key={lang.language}
                                className={authoringStyles.previewSubBlock}
                              >
                                <div className={authoringStyles.previewSubHead}>
                                  <strong>{assessmentLanguageCatalog[lang.language].label}</strong>
                                  <span className={authoringStyles.small}>
                                    {formatExecutionModeLabel(lang.executionMode)}
                                  </span>
                                </div>
                                <pre className={authoringStyles.pre}>
                                  {lang.starterCode || "(Empty starter editor)"}
                                </pre>
                              </div>
                            ))}
                          </div>
                        )}

                        {sampleTests.length > 0 && (
                          <div className={authoringStyles.previewDetailBlock}>
                            <span className={authoringStyles.previewDetailLabel}>
                              Public sample test cases
                            </span>
                            {sampleTests.map((sample, sIdx) => (
                              <div key={sIdx} className={authoringStyles.previewSubBlock}>
                                <div className={authoringStyles.previewSubHead}>
                                  <strong>Sample {sIdx + 1}</strong>
                                  <span className={authoringStyles.small}>Public · 0 weight</span>
                                </div>
                                <pre className={authoringStyles.pre}>
                                  {`Input:\n${sample.input}\n\nExpected output:\n${sample.expectedOutput}`}
                                </pre>
                                {sample.explanation && (
                                  <p className={authoringStyles.small} style={{ margin: "6px 0 0" }}>
                                    {sample.explanation}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </article>
            );
          })}

          {attachedProjects.map((project, idx) => {
            const isOpen = Boolean(openIds[project.id]);
            const rowIndex = String(draft.questions.length + idx + 1).padStart(2, "0");
            const visibleFiles = project.files.filter(
              (f) => f.role === "CANDIDATE" || f.role === "VISIBLE_TEST",
            );

            return (
              <article className={authoringStyles.savedRow} key={project.id}>
                <div className={authoringStyles.previewRowTop}>
                  <span className={authoringStyles.savedIndex}>{rowIndex}</span>
                  <strong className={authoringStyles.savedTitle}>{project.title}</strong>
                  <div className={authoringStyles.previewRowRight}>
                    <span className={authoringStyles.previewMarksTag}>
                      {project.attachedMarks} pts
                    </span>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      className={authoringStyles.savedActionBtn}
                      onClick={() => toggleOne(project.id)}
                    >
                      {isOpen ? "Close" : "Open"}
                    </button>
                  </div>
                </div>

                <div className={authoringStyles.savedRowBottom}>
                  <p className={authoringStyles.savedMeta}>
                    <span className={authoringStyles.savedKindTag}>Multi-file project</span>
                    <span aria-hidden="true">·</span>
                    <span>{project.runtimeProfileId}</span>
                    <span aria-hidden="true">·</span>
                    <span>{visibleFiles.length} visible files</span>
                  </p>
                </div>

                {isOpen && (
                  <div className={authoringStyles.savedDetails}>
                    <div className={authoringStyles.previewDetailBlock}>
                      <span className={authoringStyles.previewDetailLabel}>Project brief</span>
                      <pre className={authoringStyles.pre}>{project.description}</pre>
                    </div>
                    <div className={authoringStyles.previewDetailBlock}>
                      <span className={authoringStyles.previewDetailLabel}>
                        Visible workspace files
                      </span>
                      <div className={authoringStyles.previewFiles}>
                        {visibleFiles.map((file) => (
                          <details key={file.path}>
                            <summary>
                              {file.path} ·{" "}
                              {file.role === "VISIBLE_TEST" ? "visible test" : "candidate file"}
                            </summary>
                            <pre>{file.content}</pre>
                          </details>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
