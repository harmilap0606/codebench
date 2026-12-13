"use client";

import { useState, type FormEvent } from "react";
import { assessmentLanguageCatalog } from "@/lib/assessment-languages";
import {
  PREVIEW_CODING_LANGUAGES,
  createBlankPreviewCodingForm,
  togglePreviewCodingLanguage,
  validatePreviewCodingForm,
  type PreviewCodingFormValue,
} from "@/lib/ui/preview-coding-form";
import type { PreviewDraftQuestion } from "@/lib/ui/preview-draft-store";
import authoringStyles from "@/components/authoring/authoring.module.css";

function questionToCodingForm(
  question: PreviewDraftQuestion | null,
  defaultMarks: number,
): PreviewCodingFormValue {
  if (!question) {
    return createBlankPreviewCodingForm(defaultMarks);
  }
  const fallback = createBlankPreviewCodingForm(question.marks);
  return {
    title: question.title,
    topic: question.topic,
    difficulty: question.difficulty ?? "INTERMEDIATE",
    marks: question.marks,
    statement: question.statement,
    inputFormat: question.inputFormat ?? fallback.inputFormat,
    outputFormat: question.outputFormat ?? fallback.outputFormat,
    constraints: question.constraints ?? fallback.constraints,
    cpuTimeMs: question.cpuTimeMs ?? 2000,
    wallTimeMs: question.wallTimeMs ?? 5000,
    memoryKb: question.memoryKb ?? 128000,
    languages:
      question.languages && question.languages.length > 0
        ? question.languages.map((lang) => ({ ...lang }))
        : fallback.languages,
    tests:
      question.tests && question.tests.length > 0
        ? question.tests.map((tc) => ({ ...tc }))
        : fallback.tests,
  };
}

export default function PreviewCodingQuestionForm({
  editingQuestion,
  maxAllowedMarks,
  targetMarks,
  readOnly = false,
  onSave,
  onCancel,
}: {
  editingQuestion: PreviewDraftQuestion | null;
  maxAllowedMarks: number;
  targetMarks: number;
  readOnly?: boolean;
  onSave: (
    value: PreviewCodingFormValue,
    editingId: string | null,
  ) => { ok: boolean; error?: string };
  onCancel: () => void;
}) {
  const [form, setForm] = useState<PreviewCodingFormValue>(() =>
    questionToCodingForm(
      editingQuestion,
      Math.min(30, Math.max(5, maxAllowedMarks || 5)),
    ),
  );
  const [error, setError] = useState("");

  const isSqlMode = form.languages.some((lang) => lang.language === "sql");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnly) return;
    const valid = validatePreviewCodingForm(form);
    if (!valid.ok) {
      setError(valid.error);
      return;
    }
    const result = onSave(form, editingQuestion?.id ?? null);
    if (!result.ok) {
      setError(result.error ?? "Unable to save coding question.");
      return;
    }
    setError("");
  }

  return (
    <form className={authoringStyles.panel} onSubmit={handleSubmit}>
      <div className={authoringStyles.panelHeaderRow}>
        <div>
          <h2>{editingQuestion ? "Edit coding question" : "Add coding question"}</h2>
          <span className={authoringStyles.small}>
            Available marks budget for this question: {maxAllowedMarks} / {targetMarks} pts
          </span>
        </div>
        <div className={authoringStyles.actionsInline}>
          <button
            type="button"
            className={`${authoringStyles.button} ${authoringStyles.secondary}`}
            onClick={onCancel}
          >
            Cancel
          </button>
          <button type="submit" disabled={readOnly} className={authoringStyles.button}>
            {editingQuestion ? "Save question changes" : "Save coding question"}
          </button>
        </div>
      </div>

      <div className={authoringStyles.grid}>
        <div className={authoringStyles.compactField}>
          <label className={authoringStyles.label} htmlFor="code-title">
            Question title
          </label>
          <input
            id="code-title"
            className={authoringStyles.input}
            placeholder="e.g. LRU Cache Eviction"
            value={form.title}
            disabled={readOnly}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            required
          />
        </div>
        <div className={authoringStyles.compactField}>
          <label className={authoringStyles.label} htmlFor="code-topic">
            Topic
          </label>
          <input
            id="code-topic"
            className={authoringStyles.input}
            value={form.topic}
            disabled={readOnly}
            onChange={(e) => setForm({ ...form, topic: e.target.value })}
          />
        </div>
      </div>

      <div className={authoringStyles.grid}>
        <div className={authoringStyles.compactField}>
          <label className={authoringStyles.label} htmlFor="code-difficulty">
            Difficulty
          </label>
          <select
            id="code-difficulty"
            className={authoringStyles.select}
            value={form.difficulty}
            disabled={readOnly}
            onChange={(e) =>
              setForm({
                ...form,
                difficulty: e.target.value as PreviewCodingFormValue["difficulty"],
              })
            }
          >
            <option value="EASY">Easy</option>
            <option value="INTERMEDIATE">Intermediate</option>
            <option value="HARD">Hard</option>
          </select>
        </div>
        <div className={authoringStyles.compactField}>
          <label className={authoringStyles.label} htmlFor="code-marks">
            Maximum marks (max {maxAllowedMarks} pts)
          </label>
          <input
            id="code-marks"
            type="number"
            min={1}
            max={targetMarks}
            className={authoringStyles.input}
            value={form.marks}
            disabled={readOnly}
            onChange={(e) => setForm({ ...form, marks: Number(e.target.value) })}
          />
        </div>
      </div>

      <div className={authoringStyles.compactField}>
        <label className={authoringStyles.label} htmlFor="code-stmt">
          Question statement
        </label>
        <textarea
          id="code-stmt"
          className={`${authoringStyles.textarea} ${authoringStyles.compactTextarea}`}
          placeholder="Describe requirements, edge cases, and expected complexity…"
          value={form.statement}
          disabled={readOnly}
          onChange={(e) => setForm({ ...form, statement: e.target.value })}
          required
        />
      </div>

      <p className={authoringStyles.notice}>
        {isSqlMode
          ? "SQL questions run against an isolated SQLite database freshly created for every test."
          : "Standard input/output only."}{" "}
        Save test cases and reference solutions here, then validate the draft before publishing.
      </p>

      <div className={authoringStyles.grid}>
        <div className={authoringStyles.compactField}>
          <label className={authoringStyles.label} htmlFor="code-in">
            Input format
          </label>
          <textarea
            id="code-in"
            className={`${authoringStyles.textarea} ${authoringStyles.formatTextarea}`}
            value={form.inputFormat}
            disabled={readOnly}
            onChange={(e) => setForm({ ...form, inputFormat: e.target.value })}
            required
          />
        </div>
        <div className={authoringStyles.compactField}>
          <label className={authoringStyles.label} htmlFor="code-out">
            Output format
          </label>
          <textarea
            id="code-out"
            className={`${authoringStyles.textarea} ${authoringStyles.formatTextarea}`}
            value={form.outputFormat}
            disabled={readOnly}
            onChange={(e) => setForm({ ...form, outputFormat: e.target.value })}
            required
          />
        </div>
      </div>

      <div className={authoringStyles.compactField}>
        <label className={authoringStyles.label} htmlFor="code-const">
          Constraints
        </label>
        <input
          id="code-const"
          className={authoringStyles.input}
          value={form.constraints}
          disabled={readOnly}
          onChange={(e) => setForm({ ...form, constraints: e.target.value })}
          required
        />
      </div>

      <div className={authoringStyles.grid3}>
        <div className={authoringStyles.compactField}>
          <label className={authoringStyles.label} htmlFor="code-cpu">
            CPU limit (ms)
          </label>
          <input
            id="code-cpu"
            type="number"
            min={100}
            max={5000}
            className={authoringStyles.input}
            value={form.cpuTimeMs}
            disabled={readOnly}
            onChange={(e) => setForm({ ...form, cpuTimeMs: Number(e.target.value) })}
          />
        </div>
        <div className={authoringStyles.compactField}>
          <label className={authoringStyles.label} htmlFor="code-wall">
            Wall limit (ms)
          </label>
          <input
            id="code-wall"
            type="number"
            min={100}
            max={10000}
            className={authoringStyles.input}
            value={form.wallTimeMs}
            disabled={readOnly}
            onChange={(e) => setForm({ ...form, wallTimeMs: Number(e.target.value) })}
          />
        </div>
        <div className={authoringStyles.compactField}>
          <label className={authoringStyles.label} htmlFor="code-mem">
            Memory limit (KB)
          </label>
          <input
            id="code-mem"
            type="number"
            min={64000}
            max={128000}
            className={authoringStyles.input}
            value={form.memoryKb}
            disabled={readOnly}
            onChange={(e) => setForm({ ...form, memoryKb: Number(e.target.value) })}
          />
        </div>
      </div>

      <div className={authoringStyles.subPanel}>
        <h3>Languages and private reference solutions</h3>
        <p className={authoringStyles.small}>
          SQL is a separate question mode and cannot be mixed with programming languages in one
          question.
        </p>
        <div className={authoringStyles.checks}>
          {PREVIEW_CODING_LANGUAGES.map((lang) => {
            const checked = form.languages.some((item) => item.language === lang);
            const conflictsWithSql =
              lang === "sql"
                ? form.languages.some((item) => item.language !== "sql")
                : form.languages.some((item) => item.language === "sql");
            return (
              <label key={lang} className={authoringStyles.checkLabel}>
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={readOnly || (!checked && conflictsWithSql)}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      languages: togglePreviewCodingLanguage(
                        form.languages,
                        lang,
                        e.target.checked,
                      ),
                    })
                  }
                />{" "}
                {assessmentLanguageCatalog[lang].label}
              </label>
            );
          })}
        </div>
      </div>

      {form.languages.map((langConfig, index) => (
        <div className={authoringStyles.subPanel} key={langConfig.language}>
          <div className={authoringStyles.panelHeaderRow}>
            <strong className={authoringStyles.savedTitle}>
              {assessmentLanguageCatalog[langConfig.language].label}
            </strong>
            {langConfig.language !== "sql" &&
              ["python", "javascript"].includes(langConfig.language) && (
                <div className={authoringStyles.inlineField}>
                  <label
                    className={authoringStyles.label}
                    htmlFor={`preview-exec-mode-${index}`}
                  >
                    Submission format
                  </label>
                  <select
                    id={`preview-exec-mode-${index}`}
                    className={authoringStyles.select}
                    value={langConfig.executionMode}
                    disabled={readOnly}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        languages: form.languages.map((item, i) =>
                          i === index
                            ? {
                                ...item,
                                executionMode: e.target.value as typeof item.executionMode,
                              }
                            : item,
                        ),
                      })
                    }
                  >
                    <option value="FUNCTION">Function only</option>
                    <option value="SCRIPT">Complete stdin/stdout program</option>
                  </select>
                </div>
              )}
          </div>

          {langConfig.language === "sql" ? (
            <p className={authoringStyles.notice}>
              Candidates submit a SQLite query only. Each test runs against a fresh database
              populated by that test&apos;s fixture SQL.
            </p>
          ) : (
            !["python", "javascript"].includes(langConfig.language) && (
              <p className={authoringStyles.small}>
                Complete stdin/stdout program (SCRIPT mode).
              </p>
            )
          )}

          <div className={authoringStyles.codeStack}>
            {langConfig.executionMode === "FUNCTION" && (
              <div className={authoringStyles.compactField}>
                <p className={authoringStyles.small}>
                  Candidates write the function only. The private harness below reads test input
                  and calls that function; it executes after the submitted function.
                </p>
                <label
                  className={authoringStyles.label}
                  htmlFor={`preview-harness-${index}`}
                >
                  Private test harness (input parser and function call)
                </label>
                <textarea
                  id={`preview-harness-${index}`}
                  className={`${authoringStyles.textarea} ${authoringStyles.code}`}
                  value={langConfig.testHarnessCode}
                  disabled={readOnly}
                  required
                  onChange={(e) =>
                    setForm({
                      ...form,
                      languages: form.languages.map((item, i) =>
                        i === index ? { ...item, testHarnessCode: e.target.value } : item,
                      ),
                    })
                  }
                />
              </div>
            )}

            <div className={authoringStyles.compactField}>
              <label
                className={authoringStyles.label}
                htmlFor={`preview-starter-${index}`}
              >
                Candidate starter code{" "}
                {langConfig.executionMode === "FUNCTION"
                  ? "(function signature only)"
                  : langConfig.executionMode === "SQL"
                    ? "(starter query)"
                    : "(optional)"}
              </label>
              <textarea
                id={`preview-starter-${index}`}
                className={`${authoringStyles.textarea} ${authoringStyles.code}`}
                value={langConfig.starterCode}
                disabled={readOnly}
                required={langConfig.executionMode === "FUNCTION"}
                onChange={(e) =>
                  setForm({
                    ...form,
                    languages: form.languages.map((item, i) =>
                      i === index ? { ...item, starterCode: e.target.value } : item,
                    ),
                  })
                }
              />
            </div>

            <div className={authoringStyles.compactField}>
              <label
                className={authoringStyles.label}
                htmlFor={`preview-reference-${index}`}
              >
                Private reference{" "}
                {langConfig.executionMode === "FUNCTION"
                  ? "function"
                  : langConfig.executionMode === "SQL"
                    ? "query"
                    : "program"}
              </label>
              <textarea
                id={`preview-reference-${index}`}
                className={`${authoringStyles.textarea} ${authoringStyles.code} ${authoringStyles.codeTall}`}
                value={langConfig.referenceSolution}
                disabled={readOnly}
                required
                onChange={(e) =>
                  setForm({
                    ...form,
                    languages: form.languages.map((item, i) =>
                      i === index ? { ...item, referenceSolution: e.target.value } : item,
                    ),
                  })
                }
              />
            </div>
          </div>
        </div>
      ))}

      <div className={authoringStyles.panelHeaderRow}>
        <h3>Sample and hidden test cases</h3>
        <div className={authoringStyles.actionsInline}>
          {(["SAMPLE", "HIDDEN"] as const).map((visibility) => (
            <button
              key={visibility}
              type="button"
              className={`${authoringStyles.button} ${authoringStyles.secondary}`}
              disabled={
                readOnly ||
                form.tests.filter((t) => t.visibility === visibility).length >=
                  (visibility === "SAMPLE" ? 5 : 20)
              }
              onClick={() =>
                setForm({
                  ...form,
                  tests: [
                    ...form.tests,
                    {
                      visibility,
                      input: "",
                      expectedOutput: "",
                      explanation: "",
                      weight: visibility === "SAMPLE" ? 0 : 1,
                    },
                  ],
                })
              }
            >
              Add {visibility === "SAMPLE" ? "sample" : "hidden case"}
            </button>
          ))}
        </div>
      </div>

      {form.tests.map((tc, index) => (
        <div className={authoringStyles.subPanel} key={`${tc.visibility}-${index}`}>
          <div className={authoringStyles.panelHeaderRow}>
            <strong>
              {tc.visibility === "SAMPLE" ? "Public sample" : "Hidden scoring case"} ·{" "}
              {index + 1}
            </strong>
            <button
              type="button"
              className={`${authoringStyles.button} ${authoringStyles.secondary}`}
              disabled={
                readOnly ||
                form.tests.filter((item) => item.visibility === tc.visibility).length <= 1
              }
              onClick={() =>
                setForm({
                  ...form,
                  tests: form.tests.filter((_, i) => i !== index),
                })
              }
            >
              Remove case
            </button>
          </div>
          <div className={authoringStyles.grid}>
            <div className={authoringStyles.compactField}>
              <label
                className={authoringStyles.label}
                htmlFor={`preview-test-in-${index}`}
              >
                {isSqlMode ? "Input / SQLite fixture SQL" : "Input (whitespace preserved)"}
              </label>
              <textarea
                id={`preview-test-in-${index}`}
                className={`${authoringStyles.textarea} ${authoringStyles.code} ${authoringStyles.optionTextarea}`}
                value={tc.input}
                disabled={readOnly}
                onChange={(e) =>
                  setForm({
                    ...form,
                    tests: form.tests.map((item, i) =>
                      i === index ? { ...item, input: e.target.value } : item,
                    ),
                  })
                }
              />
            </div>
            <div className={authoringStyles.compactField}>
              <label
                className={authoringStyles.label}
                htmlFor={`preview-test-out-${index}`}
              >
                Expected output
              </label>
              <textarea
                id={`preview-test-out-${index}`}
                className={`${authoringStyles.textarea} ${authoringStyles.code} ${authoringStyles.optionTextarea}`}
                value={tc.expectedOutput}
                disabled={readOnly}
                onChange={(e) =>
                  setForm({
                    ...form,
                    tests: form.tests.map((item, i) =>
                      i === index ? { ...item, expectedOutput: e.target.value } : item,
                    ),
                  })
                }
              />
            </div>
          </div>
          {tc.visibility === "HIDDEN" ? (
            <div className={authoringStyles.compactField}>
              <label
                className={authoringStyles.label}
                htmlFor={`preview-test-weight-${index}`}
              >
                Scoring weight
              </label>
              <input
                id={`preview-test-weight-${index}`}
                type="number"
                min={1}
                max={1000}
                className={authoringStyles.input}
                value={tc.weight}
                disabled={readOnly}
                onChange={(e) =>
                  setForm({
                    ...form,
                    tests: form.tests.map((item, i) =>
                      i === index ? { ...item, weight: Number(e.target.value) } : item,
                    ),
                  })
                }
              />
            </div>
          ) : (
            <div className={authoringStyles.compactField}>
              <label
                className={authoringStyles.label}
                htmlFor={`preview-test-exp-${index}`}
              >
                Sample explanation
              </label>
              <input
                id={`preview-test-exp-${index}`}
                className={authoringStyles.input}
                value={tc.explanation}
                disabled={readOnly}
                onChange={(e) =>
                  setForm({
                    ...form,
                    tests: form.tests.map((item, i) =>
                      i === index ? { ...item, explanation: e.target.value } : item,
                    ),
                  })
                }
              />
              <p className={authoringStyles.small} style={{ margin: "4px 0 0" }}>
                Samples have zero scoring weight.
              </p>
            </div>
          )}
        </div>
      ))}

      {error && (
        <p className={authoringStyles.error} role="alert" style={{ marginTop: 12 }}>
          {error}
        </p>
      )}

      <div className={authoringStyles.actions} style={{ marginTop: 16 }}>
        <button type="submit" disabled={readOnly} className={authoringStyles.button}>
          {editingQuestion ? "Save question changes" : "Save coding question"}
        </button>
      </div>
    </form>
  );
}
