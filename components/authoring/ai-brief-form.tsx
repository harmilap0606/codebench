"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  followUpQuestions,
  generationBriefSchema,
  missingBriefFields,
  type GenerationBrief,
} from "@/lib/ai/contracts";
import {
  collectSpeechTranscript,
  speechRecognitionErrorMessage,
  type SpeechEventLike,
} from "@/lib/ai/speech";
import type { DraftDTO } from "@/lib/authoring/types";
import {
  ASSESSMENT_LANGUAGES,
  MAX_ASSESSMENT_LANGUAGES,
  type AssessmentLanguage,
} from "@/lib/assessment-languages";
import styles from "./authoring.module.css";

const extractionTimeoutMs = 330000;

type Extraction = {
  brief: GenerationBrief;
  provider: "gemini" | "groq" | "ollama" | "mock";
  model: string;
  promptVersion: string;
};

type GenerationJob = {
  id: string;
  status: "QUEUED" | "RUNNING" | "NEEDS_REVIEW" | "COMPLETED" | "FAILED";
  progress: number;
  retryAvailable?: boolean;
  error?: string | null;
  draft?: DraftDTO;
};

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((event: SpeechEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort?(): void;
};

type SpeechRecognitionWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
};

const speechLanguages = [
  ["en-US", "English (United States)"],
  ["en-GB", "English (United Kingdom)"],
  ["en-IN", "English (India)"],
  ["hi-IN", "Hindi (India)"],
  ["ur-PK", "Urdu"],
  ["bn-IN", "Bengali"],
  ["ta-IN", "Tamil"],
  ["te-IN", "Telugu"],
  ["mr-IN", "Marathi"],
] as const;

function listValue(value: readonly string[] | undefined) {
  return value?.join(", ") ?? "";
}

export default function AiBriefForm({
  versionId,
  revision,
  canGenerate,
  onGenerated,
  onJobChange,
  initialJob,
}: {
  versionId: string;
  revision: number;
  canGenerate: boolean;
  onGenerated: (draft: DraftDTO) => void;
  onJobChange: (job: GenerationJob) => void;
  initialJob?: GenerationJob;
}) {
  const [text, setText] = useState("");
  const [extraction, setExtraction] = useState<Extraction>();
  const [brief, setBrief] = useState<GenerationBrief>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState("");
  const [voiceLanguage, setVoiceLanguage] = useState("en-US");
  const [generationJob, setGenerationJob] = useState<GenerationJob | undefined>(initialJob);
  const [generationJobId, setGenerationJobId] = useState<string | undefined>(initialJob?.id);
  const [generationError, setGenerationError] = useState("");
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const voiceBaseTextRef = useRef("");
  const voiceCommittedTextRef = useRef("");
  const voiceSessionActiveRef = useRef(false);
  const voiceRestartTimerRef = useRef<number | null>(null);
  const voiceRecognizedInSessionRef = useRef(false);
  const silentRestartCountRef = useRef(0);
  const onGeneratedRef = useRef(onGenerated);
  const onJobChangeRef = useRef(onJobChange);

  useEffect(() => {
    onGeneratedRef.current = onGenerated;
  }, [onGenerated]);
  useEffect(() => {
    onJobChangeRef.current = onJobChange;
  }, [onJobChange]);

  useEffect(() => {
    const browserLanguage = navigator.language.toLowerCase();
    const matchingLanguage = speechLanguages.find(([locale]) => locale.toLowerCase() === browserLanguage)
      ?? speechLanguages.find(([locale]) => locale.split("-")[0] === browserLanguage.split("-")[0]);
    if (matchingLanguage) setVoiceLanguage(matchingLanguage[0]);
  }, []);

  useEffect(() => () => {
    voiceSessionActiveRef.current = false;
    if (voiceRestartTimerRef.current !== null) window.clearTimeout(voiceRestartTimerRef.current);
    recognitionRef.current?.abort?.();
  }, []);

  useEffect(() => {
    if (!generationJobId) return;
    let active = true;
    async function poll() {
      while (active) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        if (!active) return;
        try {
          const response = await fetch(`/api/ai/generation-jobs/${generationJobId}`, { cache: "no-store" });
          const result = await response.json();
          if (!response.ok && response.status >= 500) {
            setGenerationError("The progress service is temporarily unavailable. Rechecking automatically…");
            await new Promise((resolve) => setTimeout(resolve, 5000));
            continue;
          }
          if (!response.ok) {
            setGenerationError(result.error ?? "Unable to check generation progress.");
            return;
          }
          const job = result as GenerationJob;
          setGenerationError("");
          setGenerationJob(job);
          onJobChangeRef.current(job);
          if (job.status === "NEEDS_REVIEW" || job.status === "COMPLETED") {
            if (job.draft) onGeneratedRef.current(job.draft);
            return;
          }
          if (job.status === "FAILED") {
            return;
          }
        } catch {
          setGenerationError("Connection to the progress service was interrupted. Rechecking automatically…");
          await new Promise((resolve) => setTimeout(resolve, 5000));
        }
      }
    }
    void poll();
    return () => { active = false; };
  }, [generationJobId]);

  async function generateAssessment() {
    if (!text.trim()) {
      setGenerationError("Enter a recruiter brief before generating the assessment.");
      return;
    }
    if (!canGenerate) {
      setGenerationError("Complete assessment generation is available only in an empty draft.");
      return;
    }
    setBusy(true);
    setError("");
    setGenerationError("");
    try {
      const response = await fetch("/api/ai/assessments/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assessmentVersionId: versionId, revision, text }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Unable to queue assessment generation.");
      const job = result as GenerationJob;
      setGenerationJob(job);
      setGenerationJobId(job.id);
      onJobChangeRef.current(job);
    } catch (cause) {
      setGenerationError(cause instanceof Error ? cause.message : "Unable to connect.");
    } finally {
      setBusy(false);
    }
  }

  async function retryGeneration() {
    if (generationJob?.status !== "RUNNING") return;
    setBusy(true);
    setGenerationError("");
    try {
      const response = await fetch(`/api/ai/generation-jobs/${generationJob.id}`, { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Unable to restart assessment generation.");
      const job = result as GenerationJob;
      setGenerationJob(job);
      setGenerationJobId(job.id);
      onJobChangeRef.current(job);
    } catch (cause) {
      setGenerationError(cause instanceof Error ? cause.message : "Unable to connect.");
    } finally {
      setBusy(false);
    }
  }

  async function extract(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/ai/briefs/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, assessmentVersionId: versionId }),
        signal: AbortSignal.timeout(extractionTimeoutMs),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Unable to extract an assessment brief.");
      const parsed = generationBriefSchema.safeParse(result.brief);
      if (!parsed.success) throw new Error("The returned brief did not match the supported fields.");
      setBrief(parsed.data);
      setExtraction({
        brief: parsed.data,
        provider: result.provider,
        model: result.model,
        promptVersion: result.promptVersion,
      });
    } catch (cause) {
      setError(cause instanceof Error && cause.name === "TimeoutError"
        ? "Brief extraction timed out. Check the configured AI provider or choose a smaller/faster model."
        : cause instanceof Error ? cause.message : "Unable to connect.");
    } finally {
      setBusy(false);
    }
  }

  function startSpeechRecognition(Recognition: new () => SpeechRecognitionLike) {
    if (!voiceSessionActiveRef.current) return;

    const recognition = new Recognition();
    recognition.lang = voiceLanguage;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onstart = () => {
      setListening(true);
      setError("");
    };
    recognition.onresult = (event) => {
      const transcript = collectSpeechTranscript(event.results, voiceBaseTextRef.current);
      voiceRecognizedInSessionRef.current ||= transcript.recognized;
      voiceCommittedTextRef.current = transcript.committedText;
      setText(voiceCommittedTextRef.current);
      setInterimTranscript(transcript.interimText);
    };
    recognition.onerror = (event) => {
      const message = speechRecognitionErrorMessage(event.error);
      if (message) {
        voiceSessionActiveRef.current = false;
        setError(message);
      }
    };
    recognition.onend = () => {
      if (recognitionRef.current === recognition) recognitionRef.current = null;
      if (!voiceSessionActiveRef.current) {
        setListening(false);
        setInterimTranscript("");
        return;
      }
      if (voiceRecognizedInSessionRef.current) {
        silentRestartCountRef.current = 0;
      } else {
        silentRestartCountRef.current += 1;
        if (silentRestartCountRef.current >= 4) {
          voiceSessionActiveRef.current = false;
          setListening(false);
          setInterimTranscript("");
          setError("No speech was detected. Check that the selected language and microphone are correct, then try again.");
          return;
        }
      }
      voiceRecognizedInSessionRef.current = false;
      voiceBaseTextRef.current = voiceCommittedTextRef.current;
      const restartDelay = Math.min(1500, 250 * 2 ** Math.max(0, silentRestartCountRef.current - 1));
      voiceRestartTimerRef.current = window.setTimeout(
        () => {
          voiceRestartTimerRef.current = null;
          startSpeechRecognition(Recognition);
        },
        restartDelay,
      );
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
      setListening(true);
    } catch {
      recognitionRef.current = null;
      voiceSessionActiveRef.current = false;
      setListening(false);
      setError("Could not start voice input. Check microphone permission and try again.");
    }
  }

  function toggleVoiceInput() {
    setError("");
    if (listening) {
      voiceSessionActiveRef.current = false;
      if (voiceRestartTimerRef.current !== null) {
        window.clearTimeout(voiceRestartTimerRef.current);
        voiceRestartTimerRef.current = null;
      }
      const recognition = recognitionRef.current;
      setListening(false);
      setInterimTranscript("");
      try {
        recognition?.stop();
      } catch {
        recognitionRef.current = null;
      }
      return;
    }

    const speechWindow = window as SpeechRecognitionWindow;
    const SpeechRecognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setError("Voice input requires Chrome or Edge with speech recognition enabled. You can also type your brief.");
      return;
    }
    if (!window.isSecureContext) {
      setError("Microphone access requires a secure page. Open the website on localhost or HTTPS.");
      return;
    }

    voiceBaseTextRef.current = text;
    voiceCommittedTextRef.current = text;
    silentRestartCountRef.current = 0;
    voiceRecognizedInSessionRef.current = false;
    voiceSessionActiveRef.current = true;
    startSpeechRecognition(SpeechRecognition);
  }

  function update<K extends keyof GenerationBrief>(key: K, value: GenerationBrief[K]) {
    setBrief((current) => ({ ...current, [key]: value }));
  }

  function updateNegativeMarking(enabled: boolean) {
    setBrief((current) => ({
      ...current,
      negativeMarking: enabled
        ? { enabled: true, ...(current.negativeMarking?.penalty ? { penalty: current.negativeMarking.penalty } : {}) }
        : { enabled: false },
    }));
  }

  function updateNegativeMarkingPenalty(penalty: string) {
    setBrief((current) => {
      if (!current.negativeMarking?.enabled) return current;
      return {
        ...current,
        negativeMarking: { ...current.negativeMarking, penalty: penalty || undefined },
      };
    });
  }

  const missing = missingBriefFields(brief);
  const questions = followUpQuestions(brief);

  return (
    <section className={styles.panel}>
      <h2>AI assessment brief</h2>
      <p className={styles.subtle}>
        Describe the role and assessment requirements. Generate a complete
        editable assessment in the background, or extract an editable brief
        without changing the draft.
      </p>
      {!canGenerate && (!generationJob || generationJob.status === "FAILED") && (
        <p className={styles.notice}>
          Complete assessment generation is available only when this draft has no saved questions and no AI-generated content awaiting review. Remove saved questions or finish the pending review before generating again.
        </p>
      )}
      {generationError && generationJob?.status !== "FAILED" && <p className={styles.error} role="alert">{generationError}</p>}
      {generationJob && (generationJob.status === "QUEUED" || generationJob.status === "RUNNING") && (
        <div className={styles.notice} aria-live="polite">
          <p>{generationJob.status === "QUEUED" ? "Assessment generation is queued…" : "Generating and checking the complete assessment…"} {generationJob.progress}%</p>
          <progress max={100} value={generationJob.progress} aria-label="Assessment generation progress" />
          <p className={styles.small}>This runs in the AI worker. The draft stays unchanged until all settings and questions pass structural and consistency checks.</p>
          {generationJob.status === "RUNNING" && (
            <div>
              <p className={styles.small}>If this job is stuck, check whether it can be restarted with the saved brief.</p>
              <button type="button" className={`${styles.button} ${styles.secondary}`} disabled={busy} onClick={retryGeneration}>
                {busy ? "Checking generation…" : "Retry / restart generation"}
              </button>
            </div>
          )}
        </div>
      )}
      {generationJob?.status === "FAILED" && (
        <>
          <p className={styles.error} role="alert">{generationJob.error ?? "Generation failed. The draft was not changed."}</p>
          <p className={styles.small}>
            {text.trim()
              ? "After fixing the AI service, select Generate again below."
              : "The failed job did not retain its brief. Enter the brief again below, then select Generate again."}
          </p>
        </>
      )}
      <form onSubmit={extract}>
        <label className={styles.label} htmlFor="ai-brief-source">Recruiter brief</label>
        <textarea
          className={`${styles.textarea} ${styles.compactTextarea}`}
          id="ai-brief-source"
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={16000}
          required
          disabled={busy || listening || generationJob?.status === "QUEUED" || generationJob?.status === "RUNNING"}
          placeholder="Describe the role, skills, topics, question counts, marks, level, coding languages, duration and any assessment settings…"
        />
        {error && <p className={styles.error} role="alert">{error}</p>}
        <div className={styles.inlineToolbar}>
          <div className={styles.actionsInline}>
            <button type="button" className={styles.button}
              disabled={busy || listening || !text.trim() || !canGenerate || generationJob?.status === "QUEUED" || generationJob?.status === "RUNNING"}
              onClick={generateAssessment}>
              {busy ? "Starting generation…" : generationJob?.status === "FAILED" ? "Generate again" : "Generate complete assessment"}
            </button>
            <button type="submit" className={`${styles.button} ${styles.secondary}`} disabled={busy || listening || !text.trim()}>
              {busy ? "Working…" : "Extract brief"}
            </button>
            <button type="button" className={`${styles.button} ${styles.secondary}`}
              disabled={busy || generationJob?.status === "QUEUED" || generationJob?.status === "RUNNING"} onClick={toggleVoiceInput}>
              {listening ? "Stop voice input" : "Speak brief"}
            </button>
          </div>
          <div className={styles.inlineField}>
            <label className={styles.label} htmlFor="ai-voice-language">Voice language</label>
            <select
              className={styles.select}
              id="ai-voice-language"
              value={voiceLanguage}
              disabled={busy || listening || generationJob?.status === "QUEUED" || generationJob?.status === "RUNNING"}
              onChange={(event) => setVoiceLanguage(event.target.value)}
            >
              {speechLanguages.map(([locale, label]) => <option key={locale} value={locale}>{label}</option>)}
            </select>
          </div>
        </div>
        <p className={styles.small}>
          Voice recognition uses a separate browser speech service, not Ollama.
          The browser may send audio to that provider. Chrome or Edge and
          microphone permission are required; type your brief if the service is
          unavailable.
        </p>
        {listening && (
          <p className={styles.small} aria-live="polite">
            Listening… {interimTranscript}
          </p>
        )}
      </form>

      {extraction && (
        <div aria-live="polite" className={styles.subPanel}>
          {extraction.provider === "mock" && (
            <p className={styles.notice}>
              AI is disabled. Mock mode does not contact a model and intentionally
              returns no inferred values.
            </p>
          )}
          <div className={styles.panelHeaderRow}>
            <h3>Review extracted brief</h3>
            <p className={styles.small}>
              Source: {extraction.provider} · {extraction.model} · {extraction.promptVersion}
            </p>
          </div>
          {missing.length > 0 && (
            <>
              <p>Still needed:</p>
              <ul>{questions.map((question) => <li key={question}>{question}</li>)}</ul>
            </>
          )}
          <div className={styles.grid3}>
            <label className={styles.label}>
              Role title
              <input className={styles.input} value={brief.roleTitle ?? ""} maxLength={160}
                onChange={(event) => update("roleTitle", event.target.value || undefined)} />
            </label>
            <label className={styles.label}>
              Difficulty
              <select className={styles.select} value={brief.level ?? ""}
                onChange={(event) => update("level", event.target.value ? event.target.value as GenerationBrief["level"] : undefined)}>
                <option value="">Not specified</option>
                <option value="EASY">Easy</option>
                <option value="INTERMEDIATE">Intermediate</option>
                <option value="HARD">Hard</option>
              </select>
            </label>
            <label className={styles.label}>
              Duration (minutes)
              <input className={styles.input} type="number" min="1" max="240"
                value={brief.durationMinutes ?? ""} onChange={(event) => update("durationMinutes", event.target.value === "" ? undefined : Number(event.target.value))} />
            </label>
            <label className={styles.label}>
              Skills (comma-separated)
              <input className={styles.input} value={listValue(brief.skills)}
                onChange={(event) => {
                  const values = event.target.value.split(",").map((part) => part.trim()).filter(Boolean);
                  update("skills", values.length ? values : undefined);
                }} />
            </label>
            <label className={styles.label}>
              Topics (comma-separated)
              <input className={styles.input} value={listValue(brief.topics)}
                onChange={(event) => {
                  const values = event.target.value.split(",").map((part) => part.trim()).filter(Boolean);
                  update("topics", values.length ? values : undefined);
                }} />
            </label>
            <label className={styles.label}>
              Coding languages (up to {MAX_ASSESSMENT_LANGUAGES}; e.g. cpp, csharp)
              <input className={styles.input} value={listValue(brief.languages)}
                onChange={(event) => {
                  const supported = new Set<string>(ASSESSMENT_LANGUAGES);
                  const values = [...new Set(event.target.value.split(",").map((part) => part.trim().toLowerCase()).filter((part): part is AssessmentLanguage => supported.has(part)))];
                  update("languages", values.length ? values : undefined);
                }} />
            </label>
            <label className={styles.label}>
              MCQ count
              <input className={styles.input} type="number" min="0" max="20"
                value={brief.mcqCount ?? ""} onChange={(event) => update("mcqCount", event.target.value === "" ? undefined : Number(event.target.value))} />
            </label>
            <label className={styles.label}>
              Coding question count
              <input className={styles.input} type="number" min="0" max="20"
                value={brief.codingCount ?? ""} onChange={(event) => update("codingCount", event.target.value === "" ? undefined : Number(event.target.value))} />
            </label>
            <label className={styles.label}>
              Marks per MCQ
              <input className={styles.input} inputMode="decimal" value={brief.marksPerMcq ?? ""}
                onChange={(event) => update("marksPerMcq", event.target.value || undefined)} />
            </label>
            <label className={styles.label}>
              Marks per coding question
              <input className={styles.input} inputMode="decimal" value={brief.marksPerCoding ?? ""}
                onChange={(event) => update("marksPerCoding", event.target.value || undefined)} />
            </label>
            <label className={styles.checkLabel}>
              <input type="checkbox" checked={brief.negativeMarking?.enabled ?? false}
                onChange={(event) => updateNegativeMarking(event.target.checked)} />
              Enable MCQ negative marking
            </label>
            {brief.negativeMarking?.enabled && (
              <label className={styles.label}>
                MCQ penalty
                <input className={styles.input} inputMode="decimal" value={brief.negativeMarking.penalty ?? ""}
                  onChange={(event) => updateNegativeMarkingPenalty(event.target.value)} />
              </label>
            )}
          </div>
          <div className={styles.grid}>
            <label className={styles.label}>
              Additional constraints
              <textarea className={`${styles.textarea} ${styles.optionTextarea}`} maxLength={8000} value={brief.extraConstraints ?? ""}
                onChange={(event) => update("extraConstraints", event.target.value || undefined)} />
            </label>
            <label className={styles.label}>
              Tone or style notes
              <textarea className={`${styles.textarea} ${styles.optionTextarea}`} maxLength={1000} value={brief.toneStyle ?? ""}
                onChange={(event) => update("toneStyle", event.target.value || undefined)} />
            </label>
          </div>
          <p className={styles.small}>
            This editable brief is not yet attached to a generation job. Provider
            output is advisory and has not changed your draft.
          </p>
          {extraction.brief !== brief && <span className={styles.small}>Edited since extraction</span>}
        </div>
      )}
    </section>
  );
}
