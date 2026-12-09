"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Editor, { loader } from "@monaco-editor/react";
import type {
  AnswerInput,
  AttemptData,
  AttemptReceipt,
  CandidateQuestion,
} from "@/lib/attempts/core";
import {
  assessmentLanguageCatalog,
  type AssessmentLanguage,
} from "@/lib/assessment-languages";
import SampleRunner from "@/components/grading/sample-runner";
import CandidateResult from "@/components/grading/candidate-result";
import ProjectTerminal from "@/components/attempts/project-terminal";
import { SCORING_NOTICE } from "@/lib/grading/core";
import Logo from "@/components/landing-v2/logo";
import ThemeToggle from "@/components/landing-v2/theme-toggle";
import { useProctoring } from "./use-proctoring";
import { useCameraSnapshots } from "./use-camera-snapshots";
import { useFaceMonitoring } from "./use-face-monitoring";
import { PROCTORING_NOTICE_VERSION } from "@/lib/proctoring/core";
import "@/components/landing-v2/landing-theme.css";
import styles from "./exam-workspace.module.css";

loader.config({ paths: { vs: "/monaco/vs" } });

type Draft =
  | { kind: "MCQ"; optionId: string | null }
  | { kind: "CODING"; language: AssessmentLanguage; sourceCode: string }
  | { kind: "PROJECT"; files: { path: string; content: string }[] };

type Pending = {
  draft: Draft;
  sequence: number;
};

async function request(path: string, body?: unknown, method = "POST") {
  const r = await fetch(path, {
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
    ...(body === undefined
      ? {}
      : {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
  });
  const data = await r.json();
  if (r.status === 401) {
    data.error =
      "Session expired. Keep this tab open, sign in again in a new tab, then retry saving before the deadline.";
  }
  return { r, data };
}

function draftFor(q: CandidateQuestion): Draft {
  if (q.kind === "MCQ") return { kind: "MCQ", optionId: q.answer.optionId };
  if (q.kind === "PROJECT") return {
    kind: "PROJECT",
    files: q.answer.projectFiles ?? q.projectFiles.filter(file => file.role === "CANDIDATE").map(file => ({ path: file.path, content: file.content })),
  };
  return {
        kind: "CODING",
        language:
          q.answer.codeSubmission?.language ??
          q.languages[0]?.language ??
          "python",
        sourceCode:
          q.answer.codeSubmission?.sourceCode ??
          q.languages[0]?.starterCode ??
          "",
      };
}

function questionAnswered(question: CandidateQuestion, draft: Draft | undefined) {
  if (!draft) return false;
  if (question.kind === "MCQ") return draft.kind === "MCQ" && draft.optionId !== null;
  if (question.kind === "CODING") return draft.kind === "CODING" && draft.sourceCode.trim().length > 0;
  if (draft.kind !== "PROJECT") return false;
  return question.answer.revision > 0 || draft.files.some(file => file.content !== question.projectFiles.find(starter => starter.path === file.path)?.content);
}

export default function ExamWorkspace({ attemptId }: { attemptId: string }) {
  const [data, setData] = useState<AttemptData | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [selected, setSelected] = useState(0);
  const [selectedProjectPath, setSelectedProjectPath] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("Loading saved attempt…");
  const [dirtyCount, setDirtyCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const [dark, setDark] = useState(false);

  // Candidate experience enhancements
  const [flagged, setFlagged] = useState<Set<string>>(new Set());
  const [reviewOpen, setReviewOpen] = useState(false);
  const [timeAlert, setTimeAlert] = useState<string | null>(null);
  const alertedRef = useRef<{ fiveMin: boolean; oneMin: boolean }>({
    fiveMin: false,
    oneMin: false,
  });

  const current = useRef<AttemptData | null>(null);
  const pending = useRef(new Map<string, Pending>());
  const sequence = useRef(0);
  const busy = useRef(false);
  const finalizing = useRef(false);
  const conflict = useRef(false);
  const clock = useRef({ remaining: 0, syncedAt: 0 });
  const mounted = useRef(false);

  const base = `/api/candidate/attempts/${attemptId}`;
  const proctorActive = data?.proctoring?.enabled === true && data.attempt.state === "IN_PROGRESS";
  const cameraRequired = data?.proctoring?.mode === "CAMERA" || data?.proctoring?.mode === "CAMERA_SCREEN";
  const screenRequired = data?.proctoring?.mode === "CAMERA_SCREEN";
  const eventTimeOffsetMs = useMemo(() => data ? Date.parse(data.attempt.serverNow) - Date.now() : 0, [data?.attempt.serverNow]);
  const proctor = useProctoring({ attemptId, active: proctorActive, activeItemId: data?.questions[selected]?.id, screenRequired, eventTimeOffsetMs });
  const camera = useCameraSnapshots({ attemptId, active: proctorActive && cameraRequired, onEvent: proctor.sendEvent });
  const faceAnalysis = useFaceMonitoring({
    videoRef: camera.videoRef,
    active: proctorActive && cameraRequired && camera.cameraOn && data?.proctoring?.noticeVersion === PROCTORING_NOTICE_VERSION,
    onEvent: proctor.sendEvent,
  });

  const syncReceipt = useCallback((receipt: AttemptReceipt) => {
    clock.current = {
      remaining: Math.max(
        0,
        Date.parse(receipt.deadlineAt) - Date.parse(receipt.serverNow)
      ),
      syncedAt: performance.now(),
    };
    setRemaining(clock.current.remaining);
    if (current.current) {
      current.current = { ...current.current, attempt: receipt };
      setData(current.current);
    }
  }, []);

  const load = useCallback(async () => {
    setError("");
    try {
      const { r, data: d } = await request(base);
      if (!r.ok) throw Error(d.error ?? "Unable to load attempt.");
      current.current = d;
      pending.current.clear();
      conflict.current = false;
      setBlocked(false);
      setDirtyCount(0);
      setData(d);
      setDrafts(
        Object.fromEntries(
          (d.questions as CandidateQuestion[]).map((q) => [q.id, draftFor(q)])
        )
      );
      syncReceipt(d.attempt);
      setStatus("Displaying answers saved on the server.");
    } catch (e) {
      setError((e as Error).message);
    }
  }, [base, syncReceipt]);

  useEffect(() => {
    mounted.current = true;
    void load();
    const update = () =>
      setDark(document.documentElement.dataset.theme !== "light");
    update();
    window.addEventListener("codebench-theme-change", update);
    return () => {
      mounted.current = false;
      window.removeEventListener("codebench-theme-change", update);
    };
  }, [load]);

  const flush = useCallback(async () => {
    if (
      busy.current ||
      conflict.current ||
      !current.current ||
      current.current.attempt.state !== "IN_PROGRESS"
    )
      return false;
    busy.current = true;
    setSaving(true);
    try {
      while (pending.current.size) {
        const [id, entry] = pending.current.entries().next().value as [
          string,
          Pending,
        ];
        const q = current.current!.questions.find((item) => item.id === id)!;
        const body = {
          ...entry.draft,
          revision: q.answer.revision,
        } as AnswerInput;
        const before = current.current!.attempt.revision;
        const { r, data: d } = await request(`${base}/answers/${id}`, body, "PUT");
        if (d.closed) {
          syncReceipt(d.attempt);
          setError(
            "The attempt is closed. Unsaved changes were not included; only server-saved answers are final."
          );
          return false;
        }
        if (!r.ok) {
          if (r.status === 409) {
            conflict.current = true;
            setBlocked(true);
          }
          throw Error(d.error ?? "Save failed. Keep this tab open and retry.");
        }
        current.current = {
          ...current.current!,
          questions: current.current!.questions.map((item) => {
            if (item.id !== id) return item;
            if (item.kind === "PROJECT" && body.kind === "PROJECT") return { ...item, answer: { revision: d.answerRevision, optionId: null, codeSubmission: null, projectFiles: body.files } };
            if (item.kind === "MCQ" && body.kind === "MCQ") return { ...item, answer: { revision: d.answerRevision, optionId: body.optionId, codeSubmission: null } };
            if (item.kind === "CODING" && body.kind === "CODING") return { ...item, answer: { revision: d.answerRevision, optionId: null, codeSubmission: { language: body.language, sourceCode: body.sourceCode } } };
            return item;
          }),
        };
        const changedElsewhere =
          d.answerRevision > q.answer.revision + 1 ||
          d.attempt.revision >
            before + (d.answerRevision > q.answer.revision ? 1 : 0);
        syncReceipt(d.attempt);
        if (pending.current.get(id)?.sequence === entry.sequence)
          pending.current.delete(id);
        setDirtyCount(pending.current.size);
        if (changedElsewhere) {
          conflict.current = true;
          setBlocked(true);
          throw Error(
            "Another request changed saved answers while saving. Copy unsaved work, then reload saved answers before submitting."
          );
        }
      }
      setStatus("All changes saved on the server.");
      setError("");
      return true;
    } catch (e) {
      setStatus("Not all changes are saved. Keep this tab open.");
      setError((e as Error).message);
      return false;
    } finally {
      busy.current = false;
      if (mounted.current) setSaving(false);
    }
  }, [base, syncReceipt]);

  // Autosave check every 5 seconds
  useEffect(() => {
    const timer = setInterval(() => {
      if (!finalizing.current && pending.current.size) void flush();
    }, 5000);
    return () => clearInterval(timer);
  }, [flush]);

  // Polling every 10 seconds
  const poll = useCallback(async () => {
    if (
      busy.current ||
      finalizing.current ||
      !current.current ||
      current.current.attempt.state !== "IN_PROGRESS"
    )
      return;
    try {
      const { r, data: d } = await request(base);
      if (!r.ok) {
        setError(d.error ?? "Unable to verify saved attempt.");
        return;
      }
      if (busy.current || finalizing.current) return;
      if (
        d.attempt.state === "IN_PROGRESS" &&
        d.attempt.revision !== current.current.attempt.revision
      ) {
        conflict.current = true;
        setBlocked(true);
        setError(
          "Another tab/request changed this attempt. Copy unsaved work, then reload saved answers."
        );
        return;
      }
      syncReceipt(d.attempt);
    } catch {
      setError(
        "Connection unavailable. The server timer continues; keep this tab open and retry saving before the deadline."
      );
    }
  }, [base, syncReceipt]);

  useEffect(() => {
    const timer = setInterval(() => void poll(), 10000);
    const online = () => {
      void poll();
      if (!finalizing.current) void flush();
    };
    window.addEventListener("online", online);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", online);
    };
  }, [poll, flush]);

  // High frequency local countdown sync
  useEffect(() => {
    const timer = setInterval(() => {
      const rem = Math.max(
        0,
        clock.current.remaining - (performance.now() - clock.current.syncedAt)
      );
      setRemaining(rem);

      // WCAG 2.2.1 accessible alerts at 5 min and 1 min thresholds
      if (rem <= 300000 && rem > 290000 && !alertedRef.current.fiveMin) {
        alertedRef.current.fiveMin = true;
        setTimeAlert("5 minutes remaining in this assessment.");
        setTimeout(() => setTimeAlert(null), 8000);
      } else if (rem <= 60000 && rem > 50000 && !alertedRef.current.oneMin) {
        alertedRef.current.oneMin = true;
        setTimeAlert("1 minute remaining! Please finalize your answers.");
        setTimeout(() => setTimeAlert(null), 8000);
      }
    }, 500);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (data?.attempt.state === "IN_PROGRESS" && remaining === 0) void poll();
  }, [remaining, data?.attempt.state, poll]);

  // Unload protection
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (pending.current.size || busy.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  function edit(q: CandidateQuestion, value: Draft) {
    if (
      finalizing.current ||
      conflict.current ||
      current.current?.attempt.state !== "IN_PROGRESS" ||
      remaining <= 0
    )
      return;
    setDrafts((old) => ({ ...old, [q.id]: value }));
    pending.current.set(q.id, { draft: value, sequence: ++sequence.current });
    setDirtyCount(pending.current.size);
    setStatus("Unsaved changes — autosave checks every 5 seconds.");
  }

  async function prepareProject(
    q: Extract<CandidateQuestion, { kind: "PROJECT" }>,
    draft: Extract<Draft, { kind: "PROJECT" }>,
  ) {
    const attempt = current.current;
    if (
      !attempt ||
      busy.current ||
      finalizing.current ||
      conflict.current ||
      attempt.attempt.state !== "IN_PROGRESS" ||
      remaining <= 0
    )
      return null;
    const saved = attempt.questions.find((item) => item.id === q.id);
    if (!saved || saved.kind !== "PROJECT") return null;
    if (saved.answer.revision === 0 && !pending.current.has(q.id)) {
      pending.current.set(q.id, {
        draft,
        sequence: ++sequence.current,
      });
      setDirtyCount(pending.current.size);
    }
    if (pending.current.size && !(await flush())) return null;
    const latest = current.current?.questions.find((item) => item.id === q.id);
    return latest?.kind === "PROJECT" ? latest.answer.revision : null;
  }

  function toggleFlag(qId: string) {
    setFlagged((prev) => {
      const next = new Set(prev);
      if (next.has(qId)) next.delete(qId);
      else next.add(qId);
      return next;
    });
  }

  function downloadCode() {
    const lines = Object.entries(drafts)
      .filter(([, d]) => d.kind === "CODING" || d.kind === "PROJECT")
      .map(([id, d]) => ({ itemId: id, ...d }));
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(lines, null, 2)], { type: "application/json" })
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "codebench-own-code-backup.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function executeSubmit() {
    if (busy.current || finalizing.current || conflict.current) return;
    finalizing.current = true;
    setSubmitting(true);
    setError("");
    setReviewOpen(false);
    try {
      if (pending.current.size && !(await flush())) return;
      const { r, data: d } = await request(`${base}/submit`, {
        revision: current.current!.attempt.revision,
      });
      if (!r.ok) {
        if (r.status === 409) {
          conflict.current = true;
          setBlocked(true);
        }
        throw Error(
          d.error ??
            "Submission could not be confirmed. Retry to retrieve the authoritative receipt."
        );
      }
      syncReceipt(d.attempt);
      setStatus("Final submission confirmed by the server.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      finalizing.current = false;
      setSubmitting(false);
    }
  }

  if (!data) {
    return (
      <div className={`cb-landing ${styles.page}`}>
        <header className={styles.topBar}>
          <div className={styles.topLeft}>
            <Logo size={32} showName={true} />
          </div>
          <div className={styles.topRight}>
            <ThemeToggle />
          </div>
        </header>
        <main className={styles.mainPanel}>
          <p>{status}</p>
          {error && (
            <p className={styles.alertBar} role="alert">
              {error}{" "}
              {/Session expired/.test(error) && (
                <a
                  href="/login"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ textDecoration: "underline", color: "inherit" }}
                >
                  Sign in again in a new tab
                </a>
              )}
            </p>
          )}
          <button
            className={styles.pillBtnSecondary}
            onClick={() => void load()}
          >
            Retry loading
          </button>
        </main>
      </div>
    );
  }

  const closed = data.attempt.state !== "IN_PROGRESS";
  const q = data.questions[selected];
  const draft = q ? drafts[q.id] : null;
  const readOnly = closed || blocked || submitting || remaining <= 0;
  const seconds = Math.ceil(remaining / 1000);
  const minutes = Math.floor(seconds / 60);
  const secs = seconds % 60;

  // Closed State (Submitted or Expired)
  if (closed) {
    return (
      <div className={`cb-landing ${styles.page}`}>
        <header className={styles.topBar}>
          <div className={styles.topLeft}>
            <Link href="/candidate" className={styles.brandLink}>
              <Logo size={32} showName={true} />
            </Link>
            <div className={styles.examMeta}>
              <h1 className={styles.examTitle}>{data.assessment.title}</h1>
              <p className={styles.examSub}>
                Published version {data.assessment.version} ·{" "}
                {data.assessment.maximumMarks} marks
              </p>
            </div>
          </div>
          <div className={styles.topRight}>
            <ThemeToggle />
            <Link href="/candidate" className={styles.submitBtn}>
              Back to dashboard
            </Link>
          </div>
        </header>

        <main className={styles.closedView}>
          <section className={styles.closedCard}>
            <div className={styles.checkCircle}>✓</div>
            <h2>
              {data.attempt.state === "SUBMITTED"
                ? "Assessment Submitted"
                : "Assessment Ended"}
            </h2>
            <p style={{ color: "var(--text-soft)", margin: 0 }}>
              Finalized:{" "}
              {data.attempt.finalizedAt
                ? new Date(data.attempt.finalizedAt).toLocaleString()
                : "Awaiting server confirmation"}
            </p>
            <p style={{ maxWidth: 540, lineHeight: 1.6, margin: "8px 0" }}>
              Your server-saved answers are locked.{" "}
              {data.attempt.state === "EXPIRED"
                ? "Answers saved before the deadline were retained."
                : ""}{" "}
              Grading is processed deterministically on the server.
            </p>
            {dirtyCount > 0 && (
              <div style={{ marginTop: 12 }}>
                <p style={{ fontSize: 13, color: "var(--text-soft)" }}>
                  There were unsaved changes in this tab that were not part of
                  your final submission:
                </p>
                <button
                  className={styles.pillBtnSecondary}
                  onClick={downloadCode}
                >
                  Download tab code copy
                </button>
              </div>
            )}
          </section>

          <CandidateResult attemptId={attemptId} />
        </main>
      </div>
    );
  }

  // Active Exam Layout
  const timerClass = `${styles.timerPill} ${
    seconds <= 60
      ? styles.timerUrgent
      : seconds <= 300
      ? styles.timerWarning
      : ""
  }`;

  const isCurrentFlagged = q ? flagged.has(q.id) : false;

  return (
    <div className={`cb-landing ${styles.page}`}>
      {/* Accessibility announcer */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {timeAlert ?? status}
      </div>

      {/* Toast Alert for Time Thresholds */}
      {timeAlert && (
        <div className={styles.toastWarning} role="status">
          <span>⏰</span> {timeAlert}
        </div>
      )}

      {/* Top Navigation Bar */}
      <header className={styles.topBar}>
        <div className={styles.topLeft}>
          <div className={styles.brandLink}>
            <Logo size={32} showName={true} />
          </div>
          <div className={styles.examMeta}>
            <h1 className={styles.examTitle}>{data.assessment.title}</h1>
            <p className={styles.examSub}>
              <span>Version {data.assessment.version}</span>
              <span>•</span>
              <span>{data.assessment.maximumMarks} marks</span>
            </p>
          </div>
        </div>

        <div className={styles.topCenter}>
          <div className={styles.saveIndicator}>
            <span
              className={`${styles.saveDot} ${
                saving
                  ? styles.saveDotSaving
                  : dirtyCount > 0
                  ? styles.saveDotDirty
                  : ""
              }`}
            />
            <span>
              {saving
                ? "Saving…"
                : dirtyCount > 0
                ? `${dirtyCount} unsaved`
                : "All saved"}
            </span>
          </div>
        </div>

        <div className={styles.topRight}>
          <ThemeToggle />
          <div className={timerClass} role="timer" aria-label="Time remaining">
            <span>⏱</span>
            <span>
              {minutes}:{String(secs).padStart(2, "0")}
            </span>
          </div>
          <button
            type="button"
            className={styles.submitBtn}
            onClick={() => setReviewOpen(true)}
            disabled={submitting}
          >
            Review &amp; Submit
          </button>
        </div>
      </header>

      {proctorActive && <div className={styles.proctorBanner}>
        {proctor.warnings > 0 && <span>Warnings: {proctor.warnings}</span>}
        {camera.cameraOn && <span className={styles.cameraChip}>Camera on</span>}
        {camera.notice && <span role="status">{camera.notice}</span>}
        {faceAnalysis === "loading" && <span role="status">Loading local face and head analysis…</span>}
        {faceAnalysis === "active" && <span role="status">Local face and head analysis active</span>}
        {faceAnalysis === "unavailable" && <span role="status">Face and head analysis is unavailable; camera monitoring continues.</span>}
        {proctor.fullscreenUnavailable && <span role="status">Fullscreen is not supported on this device. Use a supported desktop browser to continue.</span>}
        {(screenRequired || data?.proctoring?.mode === "CAMERA") && <button type="button" onClick={() => void proctor.shareEntireScreen()}>{proctor.screenActive ? "Screen share active" : screenRequired ? "Share entire screen" : "Share entire screen (optional)"}</button>}
        {proctor.shareWarning && <span role="status">{proctor.shareWarning}</span>}
      </div>}
      {proctorActive && <video ref={camera.videoRef} className={styles.hiddenCamera} muted playsInline aria-hidden="true" />}
      {proctorActive && cameraRequired && !camera.cameraOn && <div className={styles.cameraGate} role="dialog" aria-modal="true" aria-label="Camera required">
        <div><h2>Camera access is required</h2><p>{camera.notice || "Allow camera access to continue the assessment."}</p><button type="button" onClick={() => void camera.requestCamera()}>Try again</button></div>
      </div>}
      {proctorActive && screenRequired && !proctor.screenActive && <div className={styles.cameraGate} role="dialog" aria-modal="true" aria-label="Screen sharing required">
        <div><h2>Share your entire screen to continue</h2><p>{proctor.shareWarning || "Choose Entire Screen in the browser prompt. CodeBench does not record screen frames."}</p><button type="button" onClick={() => void proctor.shareEntireScreen()}>Start screen share</button></div>
      </div>}
      {proctorActive && proctor.fullscreenChecked && !proctor.fullscreenSupported && <div className={styles.fullscreenGate} role="dialog" aria-modal="true" aria-label="Fullscreen required">
        <div><h2>Fullscreen is required</h2><p>This browser or device does not support fullscreen. The assessment cannot continue here; use a supported desktop browser.</p></div>
      </div>}
      {proctorActive && proctor.fullscreenSupported && !proctor.isFullscreen && <div className={styles.fullscreenGate} role="dialog" aria-modal="true" aria-label="Fullscreen required">
        <div><h2>Return to fullscreen to continue</h2>{proctor.fullscreenWarning && <p role="alert">{proctor.fullscreenWarning}</p>}<button type="button" onClick={() => void proctor.enterFullscreen()}>Return to fullscreen</button></div>
      </div>}

      {/* Error / Conflict Alert */}
      {error && (
        <div className={styles.alertBar} role="alert">
          <span>{error}</span>
          {/Session expired/.test(error) && (
            <a
              href="/login"
              target="_blank"
              rel="noopener noreferrer"
              style={{ textDecoration: "underline", color: "inherit" }}
            >
              Sign in again in a new tab
            </a>
          )}
        </div>
      )}

      {blocked && (
        <div
          className={styles.alertBar}
          style={{ background: "#fef3c7", color: "#92400e" }}
        >
          <span>
            Automatic writes are paused to avoid overwriting another tab.
          </span>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              className={styles.pillBtnSecondary}
              onClick={downloadCode}
              style={{ padding: "4px 10px", fontSize: 12 }}
            >
              Download code copy
            </button>
            <button
              className={styles.pillBtnSecondary}
              style={{ padding: "4px 10px", fontSize: 12 }}
              onClick={() => {
                if (
                  confirm(
                    "Discard this tab’s unsaved changes and load server-saved answers?"
                  )
                ) {
                  void load();
                }
              }}
            >
              Reload saved answers
            </button>
          </div>
        </div>
      )}

      {/* Main Exam Workspace */}
      <div className={styles.examLayout}>
        {/* Left Navigator Rail */}
        <aside
          className={styles.navRail}
          aria-label="Question navigation palette"
        >
          <div className={styles.railHeader}>
            <p className={styles.railTitle}>Questions</p>
            <span className={styles.progressPill}>
              {data.attempt.answeredCount}/{data.attempt.totalQuestions}
            </span>
          </div>

          <div className={styles.questionList} role="tablist">
            {data.questions.map((item, idx) => {
              const itemDraft = drafts[item.id];
              const isAnswered =
                item.kind === "MCQ"
                  ? itemDraft?.kind === "MCQ" && itemDraft.optionId !== null
                  : itemDraft?.kind === "CODING" &&
                    itemDraft.sourceCode.trim().length > 0;
              const isFlagged = flagged.has(item.id);
              const isDirty = pending.current.has(item.id);
              const isActive = idx === selected;

              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className={`${styles.questionTab} ${
                    isActive ? styles.questionTabActive : ""
                  }`}
                  onClick={() => setSelected(idx)}
                >
                  <div className={styles.tabLeft}>
                    <span className={styles.tabNumber}>
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                    <span className={styles.tabTitle}>
                      {item.title || `Question ${idx + 1}`}
                    </span>
                  </div>

                  <div className={styles.tabBadges}>
                    {isFlagged && (
                      <span
                        className={styles.badgeFlagged}
                        title="Flagged for review"
                      >
                        ⚑
                      </span>
                    )}
                    {isDirty && (
                      <span className={styles.badgeDirty} title="Unsaved edit">
                        *
                      </span>
                    )}
                    {isAnswered && (
                      <span
                        className={styles.badgeAnswered}
                        title="Answer recorded"
                      />
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <div style={{ marginTop: "auto", display: "grid", gap: 8 }}>
            <button
              type="button"
              className={styles.pillBtnSecondary}
              style={{ fontSize: 12, padding: "6px 10px" }}
              onClick={downloadCode}
            >
              Export Code Backup
            </button>
          </div>
        </aside>

        {/* Question Panel */}
        <main className={styles.mainPanel}>
          {q && draft && (
            <>
              {/* Question Header */}
              <div className={styles.qHeader}>
                <div className={styles.qTitleArea}>
                  <span className={styles.qPosition}>
                    Question {q.position} of {data.questions.length} · {q.kind}
                  </span>
                  <h2 className={styles.qTitle}>{q.title}</h2>
                  <div className={styles.qMarksRow}>
                    <span className={styles.marksChip}>{q.marks} marks</span>
                    {data.assessment.negativeMarking &&
                      q.kind === "MCQ" &&
                      Number(q.negativePenalty) > 0 && (
                        <span className={styles.penaltyChip}>
                          Penalty: -{q.negativePenalty}
                        </span>
                      )}
                  </div>
                </div>

                <button
                  type="button"
                  className={`${styles.flagBtn} ${
                    isCurrentFlagged ? styles.flagBtnActive : ""
                  }`}
                  onClick={() => toggleFlag(q.id)}
                  aria-pressed={isCurrentFlagged}
                >
                  <span>{isCurrentFlagged ? "⚑" : "⚐"}</span>
                  <span>{isCurrentFlagged ? "Flagged" : "Flag for review"}</span>
                </button>
              </div>

              {/* Question Statement */}
              <div className={styles.statement}>{q.statement}</div>

              {/* MCQ Question Mode */}
              {q.kind === "MCQ" && draft.kind === "MCQ" && (
                <div className={styles.mcqList} role="radiogroup">
                  {q.options.map((opt) => {
                    const isSelected = draft.optionId === opt.id;
                    return (
                      <label
                        key={opt.id}
                        className={`${styles.mcqOption} ${
                          isSelected ? styles.mcqOptionSelected : ""
                        }`}
                      >
                        <input
                          type="radio"
                          name={q.id}
                          className={styles.mcqRadio}
                          checked={isSelected}
                          disabled={readOnly}
                          onChange={() =>
                            edit(q, { kind: "MCQ", optionId: opt.id })
                          }
                        />
                        <span className={styles.mcqText}>{opt.text}</span>
                      </label>
                    );
                  })}

                  <button
                    type="button"
                    className={styles.clearAnswerBtn}
                    disabled={readOnly || draft.optionId === null}
                    onClick={() => edit(q, { kind: "MCQ", optionId: null })}
                  >
                    Clear answer selection
                  </button>
                </div>
              )}

              {/* Coding Question Mode */}
              {q.kind === "CODING" && draft.kind === "CODING" && (
                <div className={styles.codingSplit}>
                  {/* Left: Problem Specs & Test Cases */}
                  <div className={styles.problemPane}>
                    <div>
                      <p className={styles.sectionHead}>Input Format</p>
                      <pre className={styles.specCode}>{q.inputFormat}</pre>
                    </div>

                    <div>
                      <p className={styles.sectionHead}>Output Format</p>
                      <pre className={styles.specCode}>{q.outputFormat}</pre>
                    </div>

                    <div>
                      <p className={styles.sectionHead}>Constraints</p>
                      <pre className={styles.specCode}>{q.constraints}</pre>
                    </div>

                    <div className={styles.limitsRow}>
                      <span>CPU: {q.cpuTimeMs}ms</span>
                      <span>•</span>
                      <span>Wall: {q.wallTimeMs}ms</span>
                      <span>•</span>
                      <span>Memory: {q.memoryKb}KB</span>
                    </div>

                    {q.samples.map((t) => (
                      <div key={t.position} className={styles.sampleCard}>
                        <p className={styles.sectionHead}>
                          Sample Case {t.position}
                        </p>
                        <div className={styles.sampleGrid}>
                          <div>
                            <span style={{ fontSize: 11, fontWeight: 700 }}>
                              {q.languages.some((l) => l.language === "sql")
                                ? "Fixture SQL"
                                : "Input"}
                            </span>
                            <pre className={styles.specCode}>{t.input}</pre>
                          </div>
                          <div>
                            <span style={{ fontSize: 11, fontWeight: 700 }}>
                              Expected Output
                            </span>
                            <pre className={styles.specCode}>
                              {t.expectedOutput}
                            </pre>
                          </div>
                        </div>
                        {t.explanation && (
                          <p
                            style={{
                              fontSize: 12,
                              color: "var(--text-soft)",
                              margin: 0,
                            }}
                          >
                            {t.explanation}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Right: Code Editor & Runner */}
                  <div className={styles.editorPane}>
                    <div className={styles.langBar}>
                      <select
                        id="attempt-language"
                        className={styles.langSelect}
                        value={draft.language}
                        disabled={readOnly || dirtyCount > 0 || saving}
                        onChange={(e) => {
                          const language = e.target.value as AssessmentLanguage;
                          if (
                            confirm(
                              "Switch language and load its starter code? Previously saved code remains in server history."
                            )
                          ) {
                            edit(q, {
                              kind: "CODING",
                              language,
                              sourceCode:
                                q.languages.find((l) => l.language === language)
                                  ?.starterCode ?? "",
                            });
                          }
                        }}
                      >
                        {q.languages.map((l) => (
                          <option key={l.language} value={l.language}>
                            {assessmentLanguageCatalog[l.language].label}
                          </option>
                        ))}
                      </select>

                      <span className={styles.modeNotice}>
                        {q.languages.find((l) => l.language === draft.language)
                          ?.executionMode === "FUNCTION"
                          ? "Function mode"
                          : q.languages.find(
                              (l) => l.language === draft.language
                            )?.executionMode === "SQL"
                          ? "SQLite query mode"
                          : "Script mode"}
                      </span>
                    </div>

                    <SampleRunner
                      key={q.id}
                      attemptId={attemptId}
                      itemId={q.id}
                      sampleCount={q.samples.length}
                      disabled={readOnly || saving}
                      prepare={async () => {
                        if (
                          busy.current ||
                          finalizing.current ||
                          conflict.current
                        )
                          return null;
                        if (
                          current.current?.questions.find(
                            (item) => item.id === q.id
                          )?.answer.revision === 0 &&
                          !pending.current.has(q.id)
                        ) {
                          pending.current.set(q.id, {
                            draft,
                            sequence: ++sequence.current,
                          });
                          setDirtyCount(pending.current.size);
                        }
                        if (pending.current.size && !(await flush()))
                          return null;
                        return (
                          current.current?.questions.find(
                            (item) => item.id === q.id
                          )?.answer.revision ?? null
                        );
                      }}
                    />

                    <div className={styles.editorFrame}>
                      <Editor
                        key={q.id}
                        height="380px"
                        language={
                          assessmentLanguageCatalog[draft.language].editor
                        }
                        value={draft.sourceCode}
                        onMount={(editor) => editor.onDidPaste((event) => {
                          const pasted = editor.getModel()?.getValueInRange(event.range).length ?? 0;
                          proctor.sendEvent({ type: "PASTE", itemId: q.id, count: pasted });
                        })}
                        theme={dark ? "vs-dark" : "vs"}
                        onChange={(value) =>
                          edit(q, { ...draft, sourceCode: value ?? "" })
                        }
                        options={{
                          readOnly,
                          minimap: { enabled: false },
                          automaticLayout: true,
                          wordWrap: "on",
                          scrollBeyondLastLine: false,
                          ariaLabel: "Assessment solution code",
                          fontSize: 13,
                        }}
                      />
                    </div>

                    <details style={{ fontSize: 12, color: "var(--text-soft)" }}>
                      <summary style={{ cursor: "pointer" }}>
                        Plain-text editor fallback
                      </summary>
                      <textarea
                        aria-label="Plain-text solution code"
                        style={{
                          width: "100%",
                          height: 120,
                          marginTop: 8,
                          fontFamily: "monospace",
                          fontSize: 12,
                          padding: 8,
                          borderRadius: 8,
                          border: "1px solid var(--border)",
                          background: "var(--surface)",
                          color: "var(--text)",
                        }}
                        value={draft.sourceCode}
                        disabled={readOnly}
                        onChange={(e) =>
                          edit(q, { ...draft, sourceCode: e.target.value })
                        }
                      />
                    </details>

                  </div>
                </div>
              )}

              {q.kind === "PROJECT" && draft.kind === "PROJECT" && (() => {
                const activeFile = q.projectFiles.find(file => file.path === selectedProjectPath) ?? q.projectFiles[0];
                const draftFile = draft.files.find(file => file.path === activeFile?.path);
                const content = activeFile?.role === "CANDIDATE" ? draftFile?.content ?? activeFile.content : activeFile?.content ?? "";
                return <div>
                  <div className={styles.projectWorkspace}>
                    <aside className={styles.projectExplorer} aria-label="Project files"><strong>EXPLORER</strong>{q.projectFiles.map(file => <button type="button" key={file.path} className={file.path === activeFile?.path ? styles.projectFileSelected : ""} onClick={() => setSelectedProjectPath(file.path)}>{file.path}<small>{file.role === "VISIBLE_TEST" ? "visible test · read only" : file.editable ? "editable" : "read only"}</small></button>)}</aside>
                    <section className={styles.projectSource}><header>{activeFile?.path ?? "No files"}{activeFile?.role === "VISIBLE_TEST" && <span>Visible test</span>}</header>{activeFile && <Editor key={`${q.id}:${activeFile.path}`} height="480px" language="plaintext" value={content} theme={dark ? "vs-dark" : "vs"} onChange={value => {
                      if (!activeFile.editable || activeFile.role !== "CANDIDATE" || readOnly) return;
                      edit(q, { kind: "PROJECT", files: draft.files.map(file => file.path === activeFile.path ? { ...file, content: value ?? "" } : file) });
                    }} options={{ readOnly: readOnly || activeFile.role !== "CANDIDATE" || !activeFile.editable, minimap: { enabled: false }, automaticLayout: true, wordWrap: "on", scrollBeyondLastLine: false, ariaLabel: `Project file ${activeFile.path}`, fontSize: 13 }} />}</section>
                  </div>
                  <ProjectTerminal attemptId={attemptId} projectItemId={q.id} files={draft.files} testCommand={q.testCommand} disabled={readOnly || submitting} prepare={() => prepareProject(q, draft)} />
                </div>;
              })()}

              {/* Action Footer */}
              <div className={styles.actionFooter}>
                <div className={styles.footerLeft}>
                  <button
                    type="button"
                    className={styles.pillBtnSecondary}
                    disabled={readOnly || saving || dirtyCount === 0}
                    onClick={() => void flush()}
                  >
                    {saving ? "Saving…" : "Save answer now"}
                  </button>
                  <p
                    style={{
                      fontSize: 12,
                      color: "var(--text-soft)",
                      margin: 0,
                    }}
                  >
                    Autosaving every 5 seconds
                  </p>
                </div>

                <div className={styles.footerRight}>
                  {selected > 0 && (
                    <button
                      type="button"
                      className={styles.pillBtnSecondary}
                      onClick={() => setSelected((prev) => prev - 1)}
                    >
                      ← Previous
                    </button>
                  )}
                  {selected < data.questions.length - 1 && (
                    <button
                      type="button"
                      className={styles.pillBtnSecondary}
                      onClick={() => setSelected((prev) => prev + 1)}
                    >
                      Next question →
                    </button>
                  )}
                  <button
                    type="button"
                    className={styles.submitBtn}
                    onClick={() => setReviewOpen(true)}
                    disabled={submitting}
                  >
                    Review &amp; Submit
                  </button>
                </div>
              </div>

              <p
                style={{
                  fontSize: 11.5,
                  color: "var(--text-soft)",
                  marginTop: 20,
                  textAlign: "center",
                }}
              >
                {SCORING_NOTICE}
              </p>
            </>
          )}
        </main>
      </div>

      {/* Pre-Submission Review Modal Dialog */}
      {reviewOpen && (
        <div
          className={styles.modalBackdrop}
          role="dialog"
          aria-modal="true"
          aria-labelledby="review-modal-title"
        >
          <div className={styles.modalCard}>
            <div className={styles.modalHead}>
              <h2 id="review-modal-title" className={styles.modalTitle}>
                Review Assessment Submission
              </h2>
              <p className={styles.modalSub}>
                Please verify your answers before final submission. Once
                submitted, your saved answers lock and cannot be changed.
              </p>
            </div>

            {/* Summary statistics */}
            <div className={styles.statsBar}>
              <div className={styles.statItem}>
                <div className={styles.statVal}>
                  {data.questions.filter((item) => {
                    const d = drafts[item.id];
                    return questionAnswered(item, d);
                  }).length}
                  /{data.questions.length}
                </div>
                <div className={styles.statLbl}>Answered</div>
              </div>

              <div className={styles.statItem}>
                <div className={styles.statVal}>
                  {data.questions.filter((item) => {
                    const d = drafts[item.id];
                    return !questionAnswered(item, d);
                  }).length}
                </div>
                <div className={styles.statLbl}>Unanswered</div>
              </div>

              <div className={styles.statItem}>
                <div className={styles.statVal}>{flagged.size}</div>
                <div className={styles.statLbl}>Flagged for Review</div>
              </div>
            </div>

            {/* Questions Checklist */}
            <div className={styles.reviewGrid}>
              {data.questions.map((item, idx) => {
                const itemDraft = drafts[item.id];
                const isAnswered = questionAnswered(item, itemDraft);
                const isFlagged = flagged.has(item.id);

                return (
                  <div key={item.id} className={styles.reviewRow}>
                    <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                      <span
                        style={{
                          fontWeight: 700,
                          fontSize: 12,
                          color: "var(--text-soft)",
                        }}
                      >
                        Q{idx + 1}
                      </span>
                      <span style={{ fontWeight: 600 }}>{item.title}</span>
                    </div>

                    <div className={styles.reviewRowStatus}>
                      {isFlagged && (
                        <span style={{ color: "#f59e0b", fontSize: 12 }}>
                          ⚑ Flagged
                        </span>
                      )}
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 700,
                          color: isAnswered ? "var(--green-ink)" : "#ef4444",
                        }}
                      >
                        {isAnswered ? "✓ Answered" : "— Unanswered"}
                      </span>
                      <button
                        type="button"
                        className={styles.jumpBtn}
                        onClick={() => {
                          setSelected(idx);
                          setReviewOpen(false);
                        }}
                      >
                        Jump to
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Modal Actions */}
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.pillBtnSecondary}
                onClick={() => setReviewOpen(false)}
                disabled={submitting}
              >
                Back to Exam
              </button>
              <button
                type="button"
                className={styles.submitBtn}
                onClick={() => void executeSubmit()}
                disabled={submitting}
              >
                {submitting ? "Submitting…" : "Confirm & Submit Final"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
