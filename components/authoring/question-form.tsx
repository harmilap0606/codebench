"use client";
import { useState, type FormEvent } from "react";
import type { DraftDTO, DraftItem } from "@/lib/authoring/types";
import type { QuestionInput } from "@/lib/authoring/contracts";
import { assessmentLanguageCatalog } from "@/lib/assessment-languages";
import styles from "./authoring.module.css";

export function blankQuestion(kind: "MCQ" | "CODING"): QuestionInput {
  const common = {
    title: "",
    statement: "",
    topic: "",
    difficulty: "INTERMEDIATE" as const,
    marks: "10",
    negativePenalty: "0",
  };
  return kind === "MCQ"
    ? {
        ...common,
        kind,
        explanation: "",
        options: [
          { text: "", isCorrect: true },
          { text: "", isCorrect: false },
          { text: "", isCorrect: false },
          { text: "", isCorrect: false },
        ],
      }
    : {
        ...common,
        kind,
        negativePenalty: "0",
        inputFormat: "",
        outputFormat: "",
        constraints: "",
        cpuTimeMs: 2000,
        wallTimeMs: 5000,
        memoryKb: 128000,
        languages: [
          {
            language: "python",
            executionMode: "FUNCTION",
            starterCode: "",
            testHarnessCode: "",
            referenceSolution: "",
          },
        ],
        tests: [
          { visibility: "SAMPLE", input: "", expectedOutput: "", explanation: "", weight: 0 },
          { visibility: "HIDDEN", input: "", expectedOutput: "", explanation: "", weight: 1 },
        ],
      };
}

export default function QuestionForm({
  draft,
  item,
  kind,
  onSaved,
  onDirty,
}: {
  draft: DraftDTO;
  item?: DraftItem;
  kind: "MCQ" | "CODING";
  onSaved: (draft: DraftDTO) => void;
  onDirty: () => void;
}) {
  const [q, setQ] = useState<QuestionInput>(() =>
    item ? structuredClone(item.question) : blankQuestion(kind)
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function change(value: QuestionInput) {
    setQ(value);
    onDirty();
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        `/api/assessment-versions/${draft.id}/questions${item ? `/${item.id}` : ""}`,
        {
          method: item ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ revision: draft.revision, question: q }),
        }
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Question could not be saved.");
      onSaved(data.draft);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to connect.");
    } finally {
      setBusy(false);
    }
  }

  function text(
    key: "title" | "statement" | "topic" | "marks" | "negativePenalty",
    label: string,
    multiline = false,
    maxLength = 160
  ) {
    return (
      <div className={styles.compactField}>
        <label className={styles.label} htmlFor={`question-${key}`}>
          {label}
        </label>
        {multiline ? (
          <textarea
            className={`${styles.textarea} ${styles.compactTextarea}`}
            id={`question-${key}`}
            value={q[key]}
            maxLength={maxLength}
            required
            disabled={busy}
            onChange={(e) => change({ ...q, [key]: e.target.value })}
          />
        ) : (
          <input
            className={styles.input}
            id={`question-${key}`}
            value={q[key]}
            maxLength={maxLength}
            type={key === "marks" || key === "negativePenalty" ? "number" : "text"}
            step={key === "marks" || key === "negativePenalty" ? "0.01" : undefined}
            min={key === "marks" ? 0.01 : key === "negativePenalty" ? 0 : undefined}
            required
            disabled={busy}
            onChange={(e) => change({ ...q, [key]: e.target.value } as QuestionInput)}
          />
        )}
      </div>
    );
  }

  return (
    <form className={styles.panel} onSubmit={save}>
      <div className={styles.panelHeaderRow}>
        <div>
          <h2>
            {item ? "Edit" : "Add"} {q.kind === "MCQ" ? "MCQ" : "coding question"}
          </h2>
          <p className={styles.small}>
            Save explicitly before leaving. This authoring form contains private answers and must not be
            shared with candidates.
          </p>
        </div>
        <button className={styles.button} disabled={busy}>
          {busy ? "Saving…" : item ? "Save question changes" : "Save question"}
        </button>
      </div>

      <div className={styles.grid}>
        {text("title", "Question title")}
        {text("topic", "Topic", false, 80)}
      </div>

      <div className={q.kind === "MCQ" ? styles.grid3 : styles.grid}>
        <div className={styles.compactField}>
          <label className={styles.label} htmlFor="question-difficulty">
            Difficulty
          </label>
          <select
            className={styles.select}
            id="question-difficulty"
            value={q.difficulty}
            disabled={busy}
            onChange={(e) => change({ ...q, difficulty: e.target.value as QuestionInput["difficulty"] })}
          >
            <option value="EASY">Easy</option>
            <option value="INTERMEDIATE">Intermediate</option>
            <option value="HARD">Hard</option>
          </select>
        </div>
        {text("marks", "Maximum marks")}
        {q.kind === "MCQ" && text("negativePenalty", "Incorrect-answer penalty")}
      </div>

      {text("statement", "Question statement", true, 16000)}

      {q.kind === "MCQ" ? (
        <>
          <div className={styles.panelHeaderRow}>
            <div>
              <h3>Answer options</h3>
              <p className={styles.small}>Select exactly one correct option.</p>
            </div>
            <button
              className={`${styles.button} ${styles.secondary}`}
              type="button"
              disabled={busy || q.options.length >= 6}
              onClick={() => change({ ...q, options: [...q.options, { text: "", isCorrect: false }] })}
            >
              Add option
            </button>
          </div>
          <div className={styles.optionGrid}>
            {q.options.map((option, index) => (
              <div className={styles.optionCard} key={index}>
                <div className={styles.optionCardHead}>
                  <label className={styles.checkLabel}>
                    <input
                      type="radio"
                      name="correct-option"
                      checked={option.isCorrect}
                      disabled={busy}
                      onChange={() =>
                        change({
                          ...q,
                          options: q.options.map((o, i) => ({ ...o, isCorrect: i === index })),
                        })
                      }
                    />{" "}
                    Correct option {index + 1}
                  </label>
                  <button
                    className={`${styles.button} ${styles.secondary}`}
                    type="button"
                    disabled={busy || q.options.length <= 2}
                    onClick={() =>
                      change({ ...q, options: q.options.filter((_, i) => i !== index) })
                    }
                  >
                    Remove option
                  </button>
                </div>
                <textarea
                  aria-label={`Option ${index + 1}`}
                  className={`${styles.textarea} ${styles.optionTextarea}`}
                  value={option.text}
                  maxLength={4000}
                  required
                  disabled={busy}
                  onChange={(e) =>
                    change({
                      ...q,
                      options: q.options.map((o, i) =>
                        i === index ? { ...o, text: e.target.value } : o
                      ),
                    })
                  }
                />
              </div>
            ))}
          </div>
          <div className={styles.compactField}>
            <label className={styles.label} htmlFor="question-explanation">
              Private explanation (optional)
            </label>
            <textarea
              className={`${styles.textarea} ${styles.compactTextarea}`}
              id="question-explanation"
              value={q.explanation}
              maxLength={8000}
              disabled={busy}
              onChange={(e) => change({ ...q, explanation: e.target.value })}
            />
          </div>
        </>
      ) : (
        <>
          <p className={styles.notice}>
            {q.languages.some((language) => language.language === "sql")
              ? "SQL questions run against an isolated SQLite database freshly created for every test."
              : "Standard input/output only."}{" "}
            Save test cases and reference solutions here, then use Validate saved assessment to execute them
            before publishing.
          </p>

          <div className={styles.grid}>
            {(
              [
                ["inputFormat", "Input format"],
                ["outputFormat", "Output format"],
              ] as const
            ).map(([key, label]) => (
              <div key={key} className={styles.compactField}>
                <label className={styles.label} htmlFor={key}>
                  {label}
                </label>
                <textarea
                  className={`${styles.textarea} ${styles.formatTextarea}`}
                  id={key}
                  value={q[key]}
                  required
                  maxLength={8000}
                  disabled={busy}
                  onChange={(e) => change({ ...q, [key]: e.target.value })}
                />
              </div>
            ))}
          </div>

          <div className={styles.compactField}>
            <label className={styles.label} htmlFor="constraints">
              Constraints
            </label>
            <textarea
              className={`${styles.textarea} ${styles.formatTextarea}`}
              id="constraints"
              value={q.constraints}
              required
              maxLength={8000}
              disabled={busy}
              onChange={(e) => change({ ...q, constraints: e.target.value })}
            />
          </div>

          <div className={styles.grid3}>
            {(
              [
                ["cpuTimeMs", "CPU limit (ms)", 100, 5000],
                ["wallTimeMs", "Wall limit (ms)", 100, 10000],
                ["memoryKb", "Memory limit (KB)", 64000, 128000],
              ] as const
            ).map(([key, label, min, max]) => (
              <div key={key} className={styles.compactField}>
                <label className={styles.label} htmlFor={key}>
                  {label}
                </label>
                <input
                  className={styles.input}
                  id={key}
                  type="number"
                  min={min}
                  max={max}
                  value={q[key]}
                  required
                  disabled={busy}
                  onChange={(e) => change({ ...q, [key]: Number(e.target.value) })}
                />
              </div>
            ))}
          </div>

          <div className={styles.subPanel}>
            <h3>Languages and private reference solutions</h3>
            <p className={styles.small}>
              SQL is a separate question mode and cannot be mixed with programming languages in one question.
            </p>
            <div className={styles.checks}>
              {draft.settings.supportedLanguages.map((language) => {
                const checked = q.languages.some((l) => l.language === language);
                const conflictsWithSql =
                  language === "sql"
                    ? q.languages.some((l) => l.language !== "sql")
                    : q.languages.some((l) => l.language === "sql");
                return (
                  <label key={language} className={styles.checkLabel}>
                    <input
                      type="checkbox"
                      disabled={busy || (!checked && conflictsWithSql)}
                      checked={checked}
                      onChange={(e) =>
                        change({
                          ...q,
                          languages: e.target.checked
                            ? [
                                ...q.languages,
                                {
                                  language,
                                  executionMode: assessmentLanguageCatalog[language].defaultMode,
                                  starterCode: "",
                                  testHarnessCode: "",
                                  referenceSolution: "",
                                },
                              ]
                            : q.languages.filter((l) => l.language !== language),
                        })
                      }
                    />{" "}
                    {assessmentLanguageCatalog[language].label}
                  </label>
                );
              })}
            </div>
          </div>

          {q.languages.map((language, index) => (
            <div className={styles.subPanel} key={language.language}>
              <div className={styles.panelHeaderRow}>
                <h4>{assessmentLanguageCatalog[language.language].label}</h4>
                {language.language !== "sql" && ["python", "javascript"].includes(language.language) && (
                  <div className={styles.inlineField}>
                    <label className={styles.label} htmlFor={`execution-mode-${index}`}>
                      Submission format
                    </label>
                    <select
                      className={styles.select}
                      id={`execution-mode-${index}`}
                      value={language.executionMode}
                      disabled={busy}
                      onChange={(e) =>
                        change({
                          ...q,
                          languages: q.languages.map((l, i) =>
                            i === index
                              ? { ...l, executionMode: e.target.value as typeof l.executionMode }
                              : l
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
              {language.language === "sql" ? (
                <p className={styles.notice}>
                  Candidates submit a SQLite query only. Each test runs against a fresh database populated by
                  that test’s fixture SQL.
                </p>
              ) : (
                !["python", "javascript"].includes(language.language) && (
                  <p className={styles.small}>Complete stdin/stdout program (SCRIPT mode).</p>
                )
              )}

              <div className={styles.codeStack}>
                {language.executionMode === "FUNCTION" && (
                  <div className={styles.compactField}>
                    <p className={styles.small}>
                      Candidates write the function only. The private harness below reads test input and calls
                      that function; it is executed after the submitted function.
                    </p>
                    <label className={styles.label} htmlFor={`harness-${index}`}>
                      Private test harness (input parser and function call)
                    </label>
                    <textarea
                      className={`${styles.textarea} ${styles.code}`}
                      id={`harness-${index}`}
                      value={language.testHarnessCode}
                      maxLength={16000}
                      required
                      disabled={busy}
                      onChange={(e) =>
                        change({
                          ...q,
                          languages: q.languages.map((l, i) =>
                            i === index ? { ...l, testHarnessCode: e.target.value } : l
                          ),
                        })
                      }
                    />
                  </div>
                )}

                <div className={styles.compactField}>
                  <label className={styles.label} htmlFor={`starter-${index}`}>
                    Candidate starter code{" "}
                    {language.executionMode === "FUNCTION"
                      ? "(function signature only)"
                      : language.executionMode === "SQL"
                        ? "(starter query)"
                        : "(optional)"}
                  </label>
                  <textarea
                    className={`${styles.textarea} ${styles.code}`}
                    id={`starter-${index}`}
                    value={language.starterCode}
                    maxLength={32000}
                    required={language.executionMode === "FUNCTION"}
                    disabled={busy}
                    onChange={(e) =>
                      change({
                        ...q,
                        languages: q.languages.map((l, i) =>
                          i === index ? { ...l, starterCode: e.target.value } : l
                        ),
                      })
                    }
                  />
                </div>
                <div className={styles.compactField}>
                  <label className={styles.label} htmlFor={`reference-${index}`}>
                    Private reference{" "}
                    {language.executionMode === "FUNCTION"
                      ? "function"
                      : language.executionMode === "SQL"
                        ? "query"
                        : "program"}
                  </label>
                  <textarea
                    className={`${styles.textarea} ${styles.code} ${styles.codeTall}`}
                    id={`reference-${index}`}
                    value={language.referenceSolution}
                    required
                    maxLength={32000}
                    disabled={busy}
                    onChange={(e) =>
                      change({
                        ...q,
                        languages: q.languages.map((l, i) =>
                          i === index ? { ...l, referenceSolution: e.target.value } : l
                        ),
                      })
                    }
                  />
                </div>
              </div>
            </div>
          ))}

          <div className={styles.panelHeaderRow}>
            <h3>Sample and hidden test cases</h3>
            <div className={styles.actionsInline}>
              {(["SAMPLE", "HIDDEN"] as const).map((visibility) => (
                <button
                  className={`${styles.button} ${styles.secondary}`}
                  type="button"
                  key={visibility}
                  disabled={
                    busy ||
                    q.tests.filter((t) => t.visibility === visibility).length >=
                      (visibility === "SAMPLE" ? 5 : 20)
                  }
                  onClick={() =>
                    change({
                      ...q,
                      tests: [
                        ...q.tests,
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

          {q.tests.map((t, index) => (
            <div className={styles.subPanel} key={index}>
              <div className={styles.panelHeaderRow}>
                <strong>
                  {t.visibility === "SAMPLE" ? "Public sample" : "Hidden scoring case"} · {index + 1}
                </strong>
                <button
                  className={`${styles.button} ${styles.secondary}`}
                  type="button"
                  disabled={busy || q.tests.filter((v) => v.visibility === t.visibility).length <= 1}
                  onClick={() => change({ ...q, tests: q.tests.filter((_, i) => i !== index) })}
                >
                  Remove case
                </button>
              </div>
              <div className={styles.grid}>
                <div className={styles.compactField}>
                  <label className={styles.label} htmlFor={`test-input-${index}`}>
                    {q.languages.some((language) => language.language === "sql")
                      ? "Input / SQLite fixture SQL"
                      : "Input (whitespace preserved)"}
                  </label>
                  <textarea
                    className={`${styles.textarea} ${styles.code} ${styles.optionTextarea}`}
                    id={`test-input-${index}`}
                    value={t.input}
                    maxLength={4096}
                    disabled={busy}
                    onChange={(e) =>
                      change({
                        ...q,
                        tests: q.tests.map((v, i) => (i === index ? { ...v, input: e.target.value } : v)),
                      })
                    }
                  />
                </div>
                <div className={styles.compactField}>
                  <label className={styles.label} htmlFor={`test-output-${index}`}>
                    Expected output
                  </label>
                  <textarea
                    className={`${styles.textarea} ${styles.code} ${styles.optionTextarea}`}
                    id={`test-output-${index}`}
                    value={t.expectedOutput}
                    maxLength={4096}
                    disabled={busy}
                    onChange={(e) =>
                      change({
                        ...q,
                        tests: q.tests.map((v, i) =>
                          i === index ? { ...v, expectedOutput: e.target.value } : v
                        ),
                      })
                    }
                  />
                </div>
              </div>
              {t.visibility === "HIDDEN" ? (
                <div className={styles.compactField}>
                  <label className={styles.label} htmlFor={`test-weight-${index}`}>
                    Scoring weight
                  </label>
                  <input
                    className={styles.input}
                    id={`test-weight-${index}`}
                    type="number"
                    min={1}
                    max={1000}
                    value={t.weight}
                    required
                    disabled={busy}
                    onChange={(e) =>
                      change({
                        ...q,
                        tests: q.tests.map((v, i) =>
                          i === index ? { ...v, weight: Number(e.target.value) } : v
                        ),
                      })
                    }
                  />
                </div>
              ) : (
                <div className={styles.compactField}>
                  <label className={styles.label} htmlFor={`test-explanation-${index}`}>
                    Sample explanation
                  </label>
                  <input
                    className={styles.input}
                    id={`test-explanation-${index}`}
                    value={t.explanation}
                    maxLength={2000}
                    disabled={busy}
                    onChange={(e) =>
                      change({
                        ...q,
                        tests: q.tests.map((v, i) =>
                          i === index ? { ...v, explanation: e.target.value } : v
                        ),
                      })
                    }
                  />
                  <p className={styles.small}>Samples have zero scoring weight.</p>
                </div>
              )}
            </div>
          ))}
        </>
      )}

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.actions}>
        <button className={styles.button} disabled={busy}>
          {busy ? "Saving…" : item ? "Save question changes" : "Save question"}
        </button>
      </div>
    </form>
  );
}
