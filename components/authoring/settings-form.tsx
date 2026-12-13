"use client";
import { useState, type FormEvent } from "react";
import type { DraftDTO } from "@/lib/authoring/types";
import type { SettingsInput } from "@/lib/authoring/contracts";
import { assessmentLanguageOptions, MAX_ASSESSMENT_LANGUAGES } from "@/lib/assessment-languages";
import styles from "./authoring.module.css";

function localDate(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export default function SettingsForm({
  draft,
  onSaved,
  onDirty,
}: {
  draft: DraftDTO;
  onSaved: (draft: DraftDTO) => void;
  onDirty: () => void;
}) {
  const s = draft.settings;
  const [topics, setTopics] = useState(s.topicWeights);
  const [selectedLanguages, setSelectedLanguages] = useState(s.supportedLanguages);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const text = (key: string) => String(form.get(key) ?? "");
    const date = (key: string) => (text(key) ? new Date(text(key)).toISOString() : null);
    try {
      const settings: SettingsInput = {
        title: text("title"),
        jobTitle: text("jobTitle"),
        jobDescription: text("jobDescription"),
        skills: text("skills")
          .split(",")
          .map((v) => v.trim())
          .filter(Boolean),
        experienceLevel: text("experienceLevel"),
        difficulty: text("difficulty") as SettingsInput["difficulty"],
        durationMinutes: Number(text("durationMinutes")),
        opensAt: date("opensAt"),
        closesAt: date("closesAt"),
        targetMarks: text("targetMarks"),
        desiredMcqCount: Number(text("desiredMcqCount")),
        desiredCodingCount: Number(text("desiredCodingCount")),
        supportedLanguages: form.getAll("supportedLanguages") as SettingsInput["supportedLanguages"],
        attemptLimit: 1,
        negativeMarking: form.has("negativeMarking"),
        resultVisibility: text("resultVisibility") as SettingsInput["resultVisibility"],
        proctorMode: text("proctorMode") as SettingsInput["proctorMode"],
        topicWeights: topics,
      };
      const response = await fetch(`/api/assessment-versions/${draft.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revision: draft.revision, settings }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to save settings.");
      onSaved(data.draft);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to connect.");
    } finally {
      setBusy(false);
    }
  }

  const field = (key: keyof SettingsInput, label: string, type = "text", min?: number, max?: number) => (
    <div className={styles.compactField}>
      <label className={styles.label} htmlFor={key}>
        {label}
      </label>
      <input
        className={styles.input}
        id={key}
        name={key}
        type={type}
        defaultValue={String(s[key])}
        required
        min={min}
        max={max}
        step={key === "targetMarks" ? "0.01" : undefined}
        maxLength={type === "text" ? 160 : undefined}
        disabled={busy}
      />
    </div>
  );

  return (
    <form className={styles.panel} onSubmit={save} onChangeCapture={onDirty}>
      <div className={styles.panelHeaderRow}>
        <div>
          <h2>Assessment settings</h2>
          <p className={styles.small}>
            Changes are saved only when you click Save settings. Dates use this browser’s local time and are
            stored as timestamps.
          </p>
        </div>
        <button className={styles.button} disabled={busy}>
          {busy ? "Saving…" : "Save settings"}
        </button>
      </div>

      <div className={styles.grid}>
        {field("title", "Assessment title")}
        {field("jobTitle", "Job title")}
      </div>

      <div className={styles.grid}>
        <div className={styles.compactField}>
          <label className={styles.label} htmlFor="jobDescription">
            Job description
          </label>
          <textarea
            className={`${styles.textarea} ${styles.compactTextarea}`}
            id="jobDescription"
            name="jobDescription"
            defaultValue={s.jobDescription}
            maxLength={16000}
            required
            disabled={busy}
          />
        </div>
        <div className={styles.compactStack}>
          <div className={styles.compactField}>
            <label className={styles.label} htmlFor="skills">
              Skills (comma-separated)
            </label>
            <input
              className={styles.input}
              id="skills"
              name="skills"
              defaultValue={s.skills.join(", ")}
              disabled={busy}
            />
          </div>
          <div className={styles.grid}>
            {field("experienceLevel", "Expected experience")}
            <div className={styles.compactField}>
              <label className={styles.label} htmlFor="difficulty">
                Difficulty
              </label>
              <select
                className={styles.select}
                id="difficulty"
                name="difficulty"
                defaultValue={s.difficulty}
                disabled={busy}
              >
                <option value="EASY">Easy</option>
                <option value="INTERMEDIATE">Intermediate</option>
                <option value="HARD">Hard</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      <div className={styles.grid4}>
        {field("durationMinutes", "Duration (min)", "number", 1, 240)}
        {field("targetMarks", "Target total marks", "number", 0.01, 999999)}
        {field("desiredMcqCount", "Target MCQs", "number", 0, 20)}
        {field("desiredCodingCount", "Target coding", "number", 0, 20)}
      </div>

      <div className={styles.grid}>
        <div className={styles.compactField}>
          <label className={styles.label} htmlFor="opensAt">
            Available from (optional)
          </label>
          <input
            className={styles.input}
            type="datetime-local"
            id="opensAt"
            name="opensAt"
            defaultValue={localDate(s.opensAt)}
            disabled={busy}
          />
        </div>
        <div className={styles.compactField}>
          <label className={styles.label} htmlFor="closesAt">
            Closes at (optional)
          </label>
          <input
            className={styles.input}
            type="datetime-local"
            id="closesAt"
            name="closesAt"
            defaultValue={localDate(s.closesAt)}
            disabled={busy}
          />
        </div>
      </div>

      <fieldset className={styles.subPanel}>
        <legend>Supported languages (up to {MAX_ASSESSMENT_LANGUAGES})</legend>
        <p className={styles.small}>
          Configure each selected language’s ID from this Judge0 instance’s /languages endpoint. SQL tests use
          isolated SQLite fixtures.
        </p>
        <div className={styles.checks}>
          {assessmentLanguageOptions.map((language) => {
            const checked = selectedLanguages.includes(language.value);
            return (
              <label key={language.value} className={styles.checkLabel}>
                <input
                  type="checkbox"
                  name="supportedLanguages"
                  value={language.value}
                  checked={checked}
                  disabled={busy || (!checked && selectedLanguages.length >= MAX_ASSESSMENT_LANGUAGES)}
                  onChange={(event) =>
                    setSelectedLanguages((current) =>
                      event.target.checked
                        ? [...current, language.value]
                        : current.filter((value) => value !== language.value)
                    )
                  }
                />{" "}
                {language.label}
              </label>
            );
          })}
        </div>
      </fieldset>

      <label className={styles.checkLabel}>
        <input type="checkbox" name="negativeMarking" defaultChecked={s.negativeMarking} disabled={busy} />{" "}
        Enable MCQ negative marking
      </label>

      <div className={styles.grid}>
        <div className={styles.compactField}>
          <label className={styles.label} htmlFor="resultVisibility">
            Candidate result visibility
          </label>
          <select
            className={styles.select}
            id="resultVisibility"
            name="resultVisibility"
            defaultValue={s.resultVisibility}
            disabled={busy}
          >
            <option value="RECRUITER_ONLY">Recruiter only</option>
            <option value="AFTER_SUBMISSION">After evaluation of submission</option>
            <option value="AFTER_CLOSE">After assessment closes and evaluation completes</option>
          </select>
          <p className={styles.small}>
            One attempt per candidate in the first release. Duration and availability are server-enforced.
            Completed grading follows this frozen visibility rule. Recruiter only withholds marks from
            candidates; after-close visibility waits for the assessment closing time and completed evaluation.
          </p>
        </div>

        <div className={styles.compactField}>
          <label className={styles.label} htmlFor="proctorMode">
            Proctoring mode
          </label>
          <select
            className={styles.select}
            id="proctorMode"
            name="proctorMode"
            defaultValue={s.proctorMode}
            disabled={busy}
          >
            <option value="OFF">Off</option>
            <option value="BASIC">Browser activity and code revisions</option>
            <option value="CAMERA">Browser activity and required camera</option>
            <option value="CAMERA_SCREEN">Required camera and entire-screen share</option>
          </select>
          <p className={styles.small}>
            Requires the server proctoring flag. This choice is part of the published assessment version.
            Candidates see the notice before starting.
          </p>
        </div>
      </div>

      <div className={styles.subPanel}>
        <div className={styles.panelHeaderRow}>
          <h3>Topic weight targets (optional)</h3>
          <button
            className={`${styles.button} ${styles.secondary}`}
            type="button"
            disabled={busy || topics.length >= 20}
            onClick={() => {
              setTopics([...topics, { topic: "", percent: 100 }]);
              onDirty();
            }}
          >
            Add topic target
          </button>
        </div>
        {topics.map((topic, index) => (
          <div className={styles.topicRow} key={index}>
            <input
              aria-label={`Topic ${index + 1}`}
              className={styles.input}
              value={topic.topic}
              maxLength={80}
              required
              disabled={busy}
              onChange={(e) =>
                setTopics(topics.map((t, i) => (i === index ? { ...t, topic: e.target.value } : t)))
              }
            />
            <input
              aria-label={`Topic ${index + 1} percentage`}
              className={styles.input}
              style={{ width: 96 }}
              type="number"
              min={1}
              max={100}
              value={topic.percent}
              required
              disabled={busy}
              onChange={(e) =>
                setTopics(topics.map((t, i) => (i === index ? { ...t, percent: Number(e.target.value) } : t)))
              }
            />
            <button
              className={`${styles.button} ${styles.secondary}`}
              type="button"
              disabled={busy}
              onClick={() => {
                setTopics(topics.filter((_, i) => i !== index));
                onDirty();
              }}
            >
              Remove
            </button>
          </div>
        ))}
      </div>

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.actions}>
        <button className={styles.button} disabled={busy}>
          {busy ? "Saving…" : "Save settings"}
        </button>
      </div>
    </form>
  );
}
