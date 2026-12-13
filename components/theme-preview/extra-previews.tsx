"use client";

import { useState, type FormEvent } from "react";
import { BrandMark } from "@/components/landing-v2/logo";
import { canAddQuestion } from "@/lib/authoring/types";
import { useVoiceBrief, VOICE_BRIEF_LANGUAGES } from "@/lib/ai/use-voice-brief";
import {
  checkMarksBudget,
  validatePreviewDraft,
} from "@/lib/ui/preview-draft-validation";
import type {
  CreatedDraftSeed,
  PreviewDraftQuestion,
  PreviewDraftState,
  PreviewProjectDraft,
} from "@/lib/ui/preview-draft-store";
import {
  DEFAULT_RUBRIC,
  scoreLeaderboard,
  type LeaderboardCandidate,
} from "@/lib/leaderboard/core";
import {
  sortLeaderboardRows,
  type LeaderboardSortOrder,
} from "@/lib/leaderboard/sort";
import type { PreviewInvitation } from "@/lib/invitations/preview-invitations";
import {
  createDefaultLanguageConfig,
  type PreviewCodingFormValue,
} from "@/lib/ui/preview-coding-form";
import InvitationsPreview from "./invitations-preview";
import PreviewCodingQuestionForm from "./coding-question-editor";
import SavedDraftPreviewList from "./saved-draft-preview-list";
import VsCodeEditor from "./vscode-editor";
import examStyles from "@/components/candidate-v2/exam-workspace.module.css";
import assignStyles from "@/components/candidate-v2/assignment.module.css";
import resultStyles from "@/components/grading/candidate-result.module.css";
import createStyles from "@/components/authoring/create-form.module.css";
import authoringStyles from "@/components/authoring/authoring.module.css";
import validationStyles from "@/components/authoring/validation-panel.module.css";
import lbStyles from "@/components/grading/leaderboard.module.css";
import adminStyles from "@/components/auth/admin.module.css";
import previewStyles from "./theme-preview.module.css";

export type { CreatedDraftSeed };

const EXAM_QUESTIONS = [
  {
    id: "q1",
    index: "01",
    kind: "CODING" as const,
    title: "Sliding Window Rate Limiter",
    marks: "60.00 pts",
    prompt:
      "Implement a thread-safe fixed-window rate limiter that accepts a client key, current unix timestamp in milliseconds, max requests, and window size. Return true when the request is permitted and false when rejected.",
    starter: `export class RateLimiter {
  private hits = new Map<string, number[]>();

  allow(key: string, nowMs: number, limit: number, windowMs: number): boolean {
    const cutoff = nowMs - windowMs;
    const recent = (this.hits.get(key) ?? []).filter((ts) => ts > cutoff);
    if (recent.length >= limit) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(nowMs);
    this.hits.set(key, recent);
    return true;
  }
}`,
    samples: [
      { name: "Sample 01 — Within burst quota", output: "PASS · 4 ms" },
      { name: "Sample 02 — Reject at window edge", output: "PASS · 6 ms" },
      { name: "Sample 03 — Evict expired timestamps", output: "PASS · 9 ms" },
    ],
  },
  {
    id: "q2",
    index: "02",
    kind: "MCQ" as const,
    title: "Idempotent Webhook Retries",
    marks: "20.00 pts",
    prompt:
      "A payment webhook may be delivered more than once under network retries. Which server-side pattern guarantees a single state transition even under concurrent delivery?",
    options: [
      "Check a client-side localStorage flag before posting the request",
      "Persist a unique idempotency key constraint inside the same database transaction",
      "Debounce incoming HTTP requests for 500ms in memory",
      "Return HTTP 202 before parsing the webhook payload",
    ],
  },
];

type ExamLang = "typescript" | "javascript" | "python" | "java" | "cpp";

const EXAM_LANG_CONFIG: Record<
  ExamLang,
  { label: string; filename: string; starter: string }
> = {
  typescript: {
    label: "TypeScript",
    filename: "src/rate-limiter.ts",
    starter: EXAM_QUESTIONS[0].starter ?? "",
  },
  javascript: {
    label: "JavaScript",
    filename: "src/rate-limiter.js",
    starter: `export class SlidingWindowLimiter {
  constructor(limit, windowMs) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.buckets = new Map();
  }

  allow(clientId, nowMs) {
    const queue = this.buckets.get(clientId) ?? [];
    while (queue.length > 0 && nowMs - queue[0] >= this.windowMs) {
      queue.shift();
    }
    if (queue.length >= this.limit) return false;
    queue.push(nowMs);
    this.buckets.set(clientId, queue);
    return true;
  }
}`,
  },
  python: {
    label: "Python 3",
    filename: "rate_limiter.py",
    starter: `from collections import deque

class SlidingWindowLimiter:
    def __init__(self, limit: int, window_ms: int) -> None:
        self.limit = limit
        self.window_ms = window_ms
        self.buckets: dict[str, deque[int]] = {}

    def allow(self, client_id: str, now_ms: int) -> bool:
        queue = self.buckets.setdefault(client_id, deque())
        while queue and now_ms - queue[0] >= self.window_ms:
            queue.popleft()
        if len(queue) >= self.limit:
            return False
        queue.append(now_ms)
        return True`,
  },
  java: {
    label: "Java",
    filename: "RateLimiter.java",
    starter: `import java.util.*;

public class RateLimiter {
  private final int limit;
  private final long windowMs;
  private final Map<String, Deque<Long>> buckets = new HashMap<>();

  public RateLimiter(int limit, long windowMs) {
    this.limit = limit;
    this.windowMs = windowMs;
  }

  public boolean allow(String clientId, long nowMs) {
    Deque<Long> q = buckets.computeIfAbsent(clientId, k -> new ArrayDeque<>());
    while (!q.isEmpty() && nowMs - q.peekFirst() >= windowMs) {
      q.pollFirst();
    }
    if (q.size() >= limit) return false;
    q.addLast(nowMs);
    return true;
  }
}`,
  },
  cpp: {
    label: "C++",
    filename: "rate_limiter.cpp",
    starter: `#include <deque>
#include <string>
#include <unordered_map>

class SlidingWindowLimiter {
  int limit_;
  long long window_ms_;
  std::unordered_map<std::string, std::deque<long long>> buckets_;

public:
  SlidingWindowLimiter(int limit, long long window_ms)
      : limit_(limit), window_ms_(window_ms) {}

  bool allow(const std::string& client_id, long long now_ms) {
    auto& q = buckets_[client_id];
    while (!q.empty() && now_ms - q.front() >= window_ms_) {
      q.pop_front();
    }
    if (static_cast<int>(q.size()) >= limit_) return false;
    q.push_back(now_ms);
    return true;
  }
};`,
  },
};

export function ExamWorkspacePreview({
  onNavigate,
}: {
  onNavigate: (href: string) => boolean;
}) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [examLang, setExamLang] = useState<ExamLang>("typescript");
  const [codeByLang, setCodeByLang] = useState<Record<ExamLang, string>>({
    typescript: EXAM_LANG_CONFIG.typescript.starter,
    javascript: EXAM_LANG_CONFIG.javascript.starter,
    python: EXAM_LANG_CONFIG.python.starter,
    java: EXAM_LANG_CONFIG.java.starter,
    cpp: EXAM_LANG_CONFIG.cpp.starter,
  });
  const [selectedMcq, setSelectedMcq] = useState(1);
  const [sampleRunCount, setSampleRunCount] = useState(0);
  const [submittedNotice, setSubmittedNotice] = useState(false);

  const current = EXAM_QUESTIONS[activeIdx];
  const activeLangMeta = EXAM_LANG_CONFIG[examLang];
  const code = codeByLang[examLang];

  return (
    <div className={examStyles.page}>
      <header className={examStyles.topBar}>
        <div className={examStyles.topLeft}>
          <a
            href="/candidate"
            className={examStyles.brandLink}
            onClick={(e) => {
              e.preventDefault();
              onNavigate("/candidate");
            }}
            aria-label="Back to candidate workspace"
          >
            <BrandMark size={26} animate={false} />
          </a>
          <div className={examStyles.examMeta}>
            <h1 className={examStyles.examTitle}>Backend Systems Assessment</h1>
            <p className={examStyles.examSub}>
              <span>Kestrel Software</span>
              <span>·</span>
              <span>Version 2</span>
              <span>·</span>
              <span>Preview attempt</span>
            </p>
          </div>
        </div>

        <div className={examStyles.topCenter}>
          <span className={examStyles.saveIndicator}>
            <span className={examStyles.saveDot} aria-hidden="true" />
            All changes saved
          </span>
          <span className={examStyles.timerPill} aria-label="Remaining time">
            38:14
          </span>
        </div>

        <div className={examStyles.topRight}>
          <button
            type="button"
            className={previewStyles.examActionBtn}
            onClick={() => onNavigate("/candidate/attempts/att-3")}
          >
            View graded result →
          </button>
          <button
            type="button"
            className={previewStyles.examPrimaryBtn}
            onClick={() => setSubmittedNotice(true)}
          >
            Submit attempt
          </button>
        </div>
      </header>

      <div className={previewStyles.examLayout}>
        <aside className={previewStyles.examSidebar} aria-label="Question list">
          <p className={previewStyles.examSectionLabel}>QUESTIONS (2)</p>
          <div className={previewStyles.examQList}>
            {EXAM_QUESTIONS.map((q, idx) => (
              <button
                key={q.id}
                type="button"
                className={`${previewStyles.examQItem} ${
                  idx === activeIdx ? previewStyles.examQItemActive : ""
                }`}
                onClick={() => setActiveIdx(idx)}
              >
                <span className={previewStyles.examQNum}>{q.index}</span>
                <span className={previewStyles.examQTitle}>{q.title}</span>
                <span className={previewStyles.examQKind}>{q.kind}</span>
              </button>
            ))}
          </div>
        </aside>

        <section className={previewStyles.examPromptPane}>
          <div className={previewStyles.examPromptHead}>
            <span className={previewStyles.examSectionLabel}>
              QUESTION {current.index} · {current.kind}
            </span>
            <span className={previewStyles.examMarks}>{current.marks}</span>
          </div>
          <h2 className={previewStyles.examPromptTitle}>{current.title}</h2>
          <p className={previewStyles.examPromptText}>{current.prompt}</p>

          {current.kind === "CODING" && (
            <div className={previewStyles.examSpecGrid} aria-label="Execution constraints">
              <div className={previewStyles.examSpecItem}>
                <span className={previewStyles.examSpecLabel}>Time limit</span>
                <span className={previewStyles.examSpecValue}>2.0s / test case</span>
              </div>
              <div className={previewStyles.examSpecItem}>
                <span className={previewStyles.examSpecLabel}>Memory cap</span>
                <span className={previewStyles.examSpecValue}>256 MB</span>
              </div>
            </div>
          )}

          {submittedNotice && (
            <div className={previewStyles.examNotice} role="status">
              Preview mode: in a live session this locks your answers and queues hidden-suite
              grading.{" "}
              <button
                type="button"
                className={previewStyles.inlineLinkBtn}
                onClick={() => onNavigate("/candidate/attempts/att-3")}
              >
                Inspect sample graded result →
              </button>
            </div>
          )}

          <nav className={previewStyles.examNavFooter} aria-label="Question navigation">
            <button
              type="button"
              className={previewStyles.examActionBtn}
              disabled={activeIdx === 0}
              onClick={() => setActiveIdx((i) => Math.max(0, i - 1))}
            >
              ← Previous
            </button>
            <span className={previewStyles.examNavCounter}>
              {activeIdx + 1} / {EXAM_QUESTIONS.length}
            </span>
            <button
              type="button"
              className={previewStyles.examActionBtn}
              disabled={activeIdx === EXAM_QUESTIONS.length - 1}
              onClick={() => setActiveIdx((i) => Math.min(EXAM_QUESTIONS.length - 1, i + 1))}
            >
              Next →
            </button>
          </nav>
        </section>

        <section className={previewStyles.examWorkPane} aria-label="Answer workspace">
          {current.kind === "CODING" ? (
            <>
              <div className={previewStyles.examWorkHead}>
                <span>{activeLangMeta.filename}</span>
                <div className={previewStyles.examWorkControls}>
                  <select
                    aria-label="Select programming language"
                    className={previewStyles.examLangSelect}
                    value={examLang}
                    onChange={(e) => setExamLang(e.target.value as ExamLang)}
                  >
                    {(Object.keys(EXAM_LANG_CONFIG) as ExamLang[]).map((key) => (
                      <option key={key} value={key}>
                        {EXAM_LANG_CONFIG[key].label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className={previewStyles.examActionBtn}
                    onClick={() => setSampleRunCount((c) => c + 1)}
                  >
                    ▶ Run sample checks
                  </button>
                </div>
              </div>
              <VsCodeEditor
                value={code}
                onChange={(nextValue) =>
                  setCodeByLang((prev) => ({ ...prev, [examLang]: nextValue }))
                }
                language={examLang}
                filename={activeLangMeta.filename}
                ariaLabel="Exam code editor"
                minHeight={340}
              />
              {current.samples && (
                <div className={previewStyles.examConsoleDock} aria-label="Sample test suite">
                  <div className={previewStyles.examSamplesHead}>
                    <span className={previewStyles.examSectionLabel}>SAMPLE TEST SUITE</span>
                    <span className={previewStyles.examPass}>
                      {current.samples.length} / {current.samples.length} PASS
                      {sampleRunCount > 0 ? ` · run #${sampleRunCount}` : ""}
                    </span>
                  </div>
                  <ul className={previewStyles.examSampleList}>
                    {current.samples.map((s) => (
                      <li key={s.name} className={previewStyles.examSampleRow}>
                        <span>{s.name}</span>
                        <span className={previewStyles.examPass}>
                          {sampleRunCount > 0 ? `${s.output} (run #${sampleRunCount})` : s.output}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          ) : (
            <div className={previewStyles.examMcqWrap}>
              <div className={previewStyles.examWorkHead}>
                <span>SINGLE CHOICE</span>
                <span>Select the best answer</span>
              </div>
              <div className={previewStyles.examMcqList}>
                {current.options?.map((opt, idx) => (
                  <label
                    key={opt}
                    className={`${previewStyles.examMcqOption} ${
                      selectedMcq === idx ? previewStyles.examMcqOptionActive : ""
                    }`}
                  >
                    <input
                      type="radio"
                      name="preview-mcq"
                      checked={selectedMcq === idx}
                      onChange={() => setSelectedMcq(idx)}
                    />
                    <span>{opt}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export function CandidateResultPreview({
  onNavigate,
}: {
  onNavigate: (href: string) => boolean;
}) {
  return (
    <div>
      <a
        href="/candidate"
        className={assignStyles.back}
        onClick={(e) => {
          e.preventDefault();
          onNavigate("/candidate");
        }}
      >
        <span aria-hidden="true">←</span> Your assignments
      </a>

      <header className={assignStyles.head}>
        <p className={assignStyles.eyebrow}>Submitted attempt · Pinewood Tech</p>
        <h1>Frontend State &amp; Accessibility</h1>
        <span className={assignStyles.version}>Published version 3</span>
      </header>

      <section className={resultStyles.panel} aria-label="Attempt result">
        <div className={resultStyles.head}>
          <h2 className={resultStyles.title}>Graded outcome</h2>
          <span className={`${resultStyles.statusChip} ${resultStyles.statusDone}`}>
            Graded · Complete
          </span>
        </div>

        <div className={resultStyles.scoreCard}>
          <strong className={resultStyles.scoreValue}>
            74.00 <span>/ 80.00 pts</span>
          </strong>
          <span className={resultStyles.scoreLabel}>92.5% FINAL SCORE</span>
        </div>

        <ul className={resultStyles.questions}>
          <li className={resultStyles.question}>
            <span className={resultStyles.qName}>01 · Accessible Combobox Keyboard Navigation</span>
            <span className={resultStyles.qMarks}>40.00 / 40.00 pts</span>
            <span className={`${resultStyles.verdict} ${resultStyles.verdictGood}`}>
              12 / 12 PASS
            </span>
          </li>
          <li className={resultStyles.question}>
            <span className={resultStyles.qName}>02 · Optimistic State Queue Reconciliation</span>
            <span className={resultStyles.qMarks}>24.00 / 30.00 pts</span>
            <span className={resultStyles.verdict}>8 / 10 PASS</span>
          </li>
          <li className={resultStyles.question}>
            <span className={resultStyles.qName}>03 · ARIA Live Region Timing (MCQ)</span>
            <span className={resultStyles.qMarks}>10.00 / 10.00 pts</span>
            <span className={`${resultStyles.verdict} ${resultStyles.verdictGood}`}>
              CORRECT
            </span>
          </li>
        </ul>

        <p className={resultStyles.fine}>
          Submitted Dec 02, 2026 · 14:22 UTC · Verified by CodeBench deterministic execution runner.
        </p>
      </section>
    </div>
  );
}

export function CreateAssessmentPreview({
  onNavigate,
  onCreateDraft,
}: {
  onNavigate: (href: string) => boolean;
  onCreateDraft?: (draft: CreatedDraftSeed) => void;
}) {
  const [org, setOrg] = useState("Kestrel Software");
  const [title, setTitle] = useState("Staff Platform Engineering Evaluation");
  const [jobTitle, setJobTitle] = useState("Staff Backend Engineer");
  const [duration, setDuration] = useState("60");
  const [instructions, setInstructions] = useState(
    "Complete two coding problems and one architecture MCQ. Public sample tests may be run at any time before submitting."
  );
  const [created, setCreated] = useState(false);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const seed: CreatedDraftSeed = {
      org,
      title: title.trim() || "Untitled Assessment Draft",
      jobTitle: jobTitle.trim() || "Software Engineer",
      duration: Math.max(10, Math.min(240, Number(duration) || 60)),
      instructions: instructions.trim(),
    };
    if (onCreateDraft) {
      onCreateDraft(seed);
      return;
    }
    setCreated(true);
  }

  const wordCount = instructions.trim() ? instructions.trim().split(/\s+/).length : 0;
  const checks = [
    { label: "Organization", done: Boolean(org) },
    { label: "Assessment title", done: title.trim().length > 0 },
    { label: "Target role", done: jobTitle.trim().length > 0 },
    { label: "Time limit & brief", done: Number(duration) >= 10 && instructions.trim().length > 0 },
  ];
  const readyCount = checks.filter((c) => c.done).length;
  const allReady = readyCount === checks.length;

  return (
    <div className={createStyles.page}>
      <form className={createStyles.workbenchForm} onSubmit={handleSubmit}>
        <header className={createStyles.header}>
          <div className={createStyles.headerMain}>
            <p className={createStyles.eyebrow}>Recruiter authoring</p>
            <h1 className={createStyles.title}>Create a new assessment</h1>
          </div>
          <div className={createStyles.headerMeta}>
            <span className={createStyles.scopeTag}>Private draft</span>
            <span className={`${createStyles.scopeTag} ${allReady ? createStyles.scopeTagReady : ""}`}>
              {readyCount}/4 ready
            </span>
          </div>
        </header>

        <div className={createStyles.splitGrid}>
          <section className={createStyles.editorCard} aria-label="Assessment details">
            <div className={createStyles.sectionLabelRow}>
              <h2 className={createStyles.sectionLabel}>Draft specification</h2>
              <span className={createStyles.sectionHint}>Scoped to organization</span>
            </div>

            <div className={createStyles.fieldRow}>
              <div className={createStyles.field}>
                <label className={createStyles.label} htmlFor="preview-org">
                  Organization
                </label>
                <select
                  id="preview-org"
                  className={createStyles.select}
                  value={org}
                  onChange={(e) => setOrg(e.target.value)}
                >
                  <option value="Kestrel Software">Kestrel Software</option>
                  <option value="Pinewood Tech">Pinewood Tech</option>
                </select>
              </div>

              <div className={createStyles.field}>
                <div className={createStyles.labelRow}>
                  <label className={createStyles.label} htmlFor="preview-duration">
                    Time limit (minutes)
                  </label>
                  <span className={createStyles.counter}>10–240 min</span>
                </div>
                <input
                  id="preview-duration"
                  type="number"
                  min={10}
                  max={240}
                  className={createStyles.input}
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                />
              </div>
            </div>

            <div className={createStyles.fieldRow}>
              <div className={createStyles.field}>
                <div className={createStyles.labelRow}>
                  <label className={createStyles.label} htmlFor="preview-title">
                    Assessment title
                  </label>
                  <span className={createStyles.counter}>{title.length}/160</span>
                </div>
                <input
                  id="preview-title"
                  className={createStyles.input}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                />
              </div>

              <div className={createStyles.field}>
                <div className={createStyles.labelRow}>
                  <label className={createStyles.label} htmlFor="preview-job">
                    Target role / job title
                  </label>
                  <span className={createStyles.counter}>{jobTitle.length}/160</span>
                </div>
                <input
                  id="preview-job"
                  className={createStyles.input}
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                />
              </div>
            </div>

            <div className={createStyles.field}>
              <div className={createStyles.labelRow}>
                <label className={createStyles.label} htmlFor="preview-instructions">
                  Candidate instructions / hiring requirement
                </label>
                <span className={createStyles.counter}>
                  {wordCount} words · {instructions.length.toLocaleString()} chars
                </span>
              </div>
              <textarea
                id="preview-instructions"
                className={createStyles.textarea}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
              />
              <span className={createStyles.hint}>
                Enforced strictly on the server once the candidate starts their attempt. Used to
                tailor AI-generated questions.
              </span>
            </div>

            {created && (
              <p className={previewStyles.examNotice} role="status">
                Preview draft ready for &ldquo;{title}&rdquo; ({org}, {duration} min). Connect
                PostgreSQL to persist and publish drafts.
              </p>
            )}
          </section>

          <aside className={createStyles.blueprintRail} aria-label="Live draft blueprint">
            <div className={createStyles.railCard}>
              <div className={createStyles.railHead}>
                <h2 className={createStyles.railTitle}>Draft blueprint</h2>
                <span
                  className={`${createStyles.railStatus} ${
                    allReady ? createStyles.railStatusReady : ""
                  }`}
                >
                  {allReady ? "READY" : `${readyCount}/4 COMPLETE`}
                </span>
              </div>

              <dl className={createStyles.specList}>
                <div className={createStyles.specRow}>
                  <dt>Organization</dt>
                  <dd>{org}</dd>
                </div>
                <div className={createStyles.specRow}>
                  <dt>Assessment</dt>
                  <dd className={title.trim() ? undefined : createStyles.specPlaceholder}>
                    {title.trim() || "Untitled draft"}
                  </dd>
                </div>
                <div className={createStyles.specRow}>
                  <dt>Role</dt>
                  <dd className={jobTitle.trim() ? undefined : createStyles.specPlaceholder}>
                    {jobTitle.trim() || "Not specified"}
                  </dd>
                </div>
                <div className={createStyles.specRow}>
                  <dt>Time limit</dt>
                  <dd>{duration ? `${duration} min (server-enforced)` : "Not set"}</dd>
                </div>
                <div className={createStyles.specRow}>
                  <dt>Brief</dt>
                  <dd className={wordCount > 0 ? undefined : createStyles.specPlaceholder}>
                    {wordCount > 0 ? `${wordCount} words (${instructions.length} chars)` : "Empty"}
                  </dd>
                </div>
              </dl>

              <ul className={createStyles.checklist} aria-label="Required field readiness">
                {checks.map((item) => (
                  <li
                    key={item.label}
                    className={`${createStyles.checkItem} ${
                      item.done ? createStyles.checkItemDone : ""
                    }`}
                  >
                    <span>{item.label}</span>
                    <span className={createStyles.checkFlag}>{item.done ? "[OK]" : "[REQ]"}</span>
                  </li>
                ))}
              </ul>

              <div className={createStyles.pipeline} aria-label="Authoring workflow">
                <div className={`${createStyles.pipelineStep} ${createStyles.pipelineStepActive}`}>
                  <span className={createStyles.pipelineNum}>01</span>
                  <span className={createStyles.pipelineText}>Create draft</span>
                </div>
                <div className={createStyles.pipelineStep}>
                  <span className={createStyles.pipelineNum}>02</span>
                  <span className={createStyles.pipelineText}>Add / AI brief</span>
                </div>
                <div className={createStyles.pipelineStep}>
                  <span className={createStyles.pipelineNum}>03</span>
                  <span className={createStyles.pipelineText}>Validate &amp; ship</span>
                </div>
              </div>

              <div className={createStyles.actions}>
                <button type="submit" className={createStyles.btn}>
                  Create draft →
                </button>
                <button
                  type="button"
                  className={createStyles.secondaryBtn}
                  onClick={() => onNavigate("/recruiter/assessments/asmt-1/projects")}
                >
                  Multi-file project studio →
                </button>
                <button
                  type="button"
                  className={createStyles.secondaryBtn}
                  onClick={() => onNavigate("/recruiter/assessments")}
                >
                  Back to assessments
                </button>
              </div>
            </div>
          </aside>
        </div>
      </form>
    </div>
  );
}

export function DraftEditorPreview({
  draft,
  onDraftChange,
  attachedProjects,
  onUpdateProjectMarks,
  onDetachProject,
  onOpenProject,
  invitations = [],
  onInvitationsChange,
  onNavigate,
}: {
  draft: PreviewDraftState;
  onDraftChange: (
    updater: PreviewDraftState | ((prev: PreviewDraftState) => PreviewDraftState),
  ) => void;
  attachedProjects: PreviewProjectDraft[];
  onUpdateProjectMarks: (
    projectId: string,
    marks: number,
  ) => { ok: boolean; error?: string; message?: string };
  onDetachProject: (projectId: string) => void;
  onOpenProject: (projectId: string) => void;
  invitations?: PreviewInvitation[];
  onInvitationsChange?: (
    updater: PreviewInvitation[] | ((prev: PreviewInvitation[]) => PreviewInvitation[]),
  ) => void;
  onNavigate: (href: string) => boolean;
}) {
  const [mode, setMode] = useState<
    "overview" | "settings" | "MCQ" | "CODING" | "ai-brief" | "preview"
  >("overview");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [limitError, setLimitError] = useState("");
  const [marksInputs, setMarksInputs] = useState<Record<string, string>>({});

  // Settings form draft buffer (synced when opening Edit settings)
  const [editTitle, setEditTitle] = useState(draft.title);
  const [editJobTitle, setEditJobTitle] = useState(draft.jobTitle);
  const [editDuration, setEditDuration] = useState(draft.duration);
  const [editTargetMarks, setEditTargetMarks] = useState(draft.targetMarks);
  const [editDesiredMcq, setEditDesiredMcq] = useState(draft.desiredMcq);
  const [editDesiredCoding, setEditDesiredCoding] = useState(draft.desiredCoding);
  const [editDesiredMultiFile, setEditDesiredMultiFile] = useState(
    draft.desiredMultiFile,
  );
  const [editVisibility, setEditVisibility] = useState(draft.visibility);
  const [editProctorMode, setEditProctorMode] = useState(draft.proctorMode);
  const [editInstructions, setEditInstructions] = useState(draft.instructions);

  // Add MCQ state
  const [mcqTitle, setMcqTitle] = useState("");
  const [mcqTopic, setMcqTopic] = useState("Architecture");
  const [mcqMarks, setMcqMarks] = useState(20);
  const [mcqStatement, setMcqStatement] = useState("");
  const [mcqOptions, setMcqOptions] = useState(["", "", "", ""]);
  const [mcqCorrect, setMcqCorrect] = useState(0);

  const [editingCodingId, setEditingCodingId] = useState<string | null>(null);

  // AI Brief & Voice state
  const [aiPrompt, setAiPrompt] = useState(
    `Hiring for ${draft.jobTitle} at ${draft.org}. Focus on distributed rate limiting, idempotent retries, and low-latency API design.`,
  );
  const [aiExtracted, setAiExtracted] = useState<string | null>(null);
  const voice = useVoiceBrief({
    text: aiPrompt,
    onChangeText: setAiPrompt,
  });

  const isPublished = draft.state === "PUBLISHED";
  const existingKinds = draft.questions.map((q) => q.kind);
  const mcqCount = draft.questions.filter((q) => q.kind === "MCQ").length;
  const codingCount = draft.questions.filter((q) => q.kind === "CODING").length;
  const multiFileCount = attachedProjects.length;
  const totalQuestionCount = mcqCount + codingCount + multiFileCount;

  const standardMarks = draft.questions.reduce((sum, q) => sum + q.marks, 0);
  const projectMarks = attachedProjects.reduce((sum, p) => sum + p.attachedMarks, 0);
  const totalMarks = standardMarks + projectMarks;
  const remainingMarks = Math.max(0, draft.targetMarks - totalMarks);

  const canAddMcq =
    !isPublished &&
    canAddQuestion("MCQ", existingKinds, {
      desiredMcqCount: draft.desiredMcq,
      desiredCodingCount: draft.desiredCoding,
    });
  const canAddCoding =
    !isPublished &&
    canAddQuestion("CODING", existingKinds, {
      desiredMcqCount: draft.desiredMcq,
      desiredCodingCount: draft.desiredCoding,
    });

  const validation = validatePreviewDraft({
    mcqCount,
    desiredMcq: draft.desiredMcq,
    codingCount,
    desiredCoding: draft.desiredCoding,
    multiFileCount,
    desiredMultiFile: draft.desiredMultiFile,
    totalMarks,
    targetMarks: draft.targetMarks,
    aiReviewed: draft.aiReviewed,
  });

  function openSettingsMode() {
    if (isPublished) return;
    setEditTitle(draft.title);
    setEditJobTitle(draft.jobTitle);
    setEditDuration(draft.duration);
    setEditTargetMarks(draft.targetMarks);
    setEditDesiredMcq(draft.desiredMcq);
    setEditDesiredCoding(draft.desiredCoding);
    setEditDesiredMultiFile(draft.desiredMultiFile);
    setEditVisibility(draft.visibility);
    setEditProctorMode(draft.proctorMode);
    setEditInstructions(draft.instructions);
    setLimitError("");
    setMode("settings");
  }

  function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    if (isPublished) return;
    const nextTarget = Math.max(10, Math.round(editTargetMarks || 100));
    const nextMcq = Math.max(0, Math.round(editDesiredMcq || 0));
    const nextCoding = Math.max(0, Math.round(editDesiredCoding || 0));
    const nextMulti = Math.max(0, Math.round(editDesiredMultiFile || 0));

    if (nextMcq + nextCoding + nextMulti === 0) {
      setLimitError(
        "Set at least one desired question (MCQ, Coding, or Multi-file) before saving settings.",
      );
      return;
    }

    onDraftChange((prev) => ({
      ...prev,
      title: editTitle.trim() || prev.title,
      jobTitle: editJobTitle.trim() || prev.jobTitle,
      duration: Math.max(10, Math.round(editDuration || 60)),
      targetMarks: nextTarget,
      desiredMcq: nextMcq,
      desiredCoding: nextCoding,
      desiredMultiFile: nextMulti,
      visibility: editVisibility,
      proctorMode: editProctorMode,
      instructions: editInstructions.trim() || prev.instructions,
      revision: prev.revision + 1,
      validationState: "IDLE",
      statusMsg: `Settings saved · rev ${prev.revision + 1}`,
    }));
    setLimitError("");
    setMode("overview");
  }

  function handleCreateNextEditableVersion() {
    onDraftChange((prev) => ({
      ...prev,
      state: "DRAFT",
      version: prev.version + 1,
      revision: 1,
      validationState: "IDLE",
      statusMsg: `Editable v${prev.version + 1} draft ready`,
    }));
    setLimitError("");
  }

  function handleAddMcq(e: FormEvent) {
    e.preventDefault();
    if (!canAddMcq) {
      setLimitError(
        `MCQ limit reached (${mcqCount}/${draft.desiredMcq}). Increase Desired MCQs in Edit settings or remove an existing MCQ first.`,
      );
      return;
    }
    if (!mcqTitle.trim()) {
      setLimitError("Enter a title for the MCQ.");
      return;
    }
    const budget = checkMarksBudget({
      currentTotalMarks: totalMarks,
      targetMarks: draft.targetMarks,
      nextItemMarks: mcqMarks,
    });
    if (!budget.ok) {
      setLimitError(budget.error ?? "Question marks exceed Target marks.");
      return;
    }
    const nextQ: PreviewDraftQuestion = {
      id: `dq-${Date.now()}`,
      kind: "MCQ",
      title: mcqTitle.trim(),
      topic: mcqTopic.trim() || "General",
      marks: Math.round(mcqMarks),
      statement: mcqStatement.trim() || "Select the best architectural choice.",
      options: mcqOptions.map((o, i) => o.trim() || `Option ${String.fromCharCode(65 + i)}`),
      correctIdx: mcqCorrect,
    };
    onDraftChange((prev) => ({
      ...prev,
      questions: [...prev.questions, nextQ],
      revision: prev.revision + 1,
      validationState: "IDLE",
      statusMsg: `Added MCQ "${nextQ.title}" (${nextQ.marks} pts)`,
    }));
    setMcqTitle("");
    setMcqStatement("");
    setMcqOptions(["", "", "", ""]);
    setLimitError("");
    setMode("overview");
  }

  function handleSaveCoding(
    form: PreviewCodingFormValue,
    editingId: string | null,
  ): { ok: boolean; error?: string } {
    if (isPublished) {
      return { ok: false, error: "Published versions are frozen. Create an editable draft first." };
    }
    const existing = editingId ? draft.questions.find((q) => q.id === editingId) : null;
    if (!existing && !canAddCoding) {
      const msg = `Coding limit reached (${codingCount}/${draft.desiredCoding}). Increase Desired Coding in Edit settings or remove an existing coding question first.`;
      setLimitError(msg);
      return { ok: false, error: msg };
    }
    const budget = checkMarksBudget({
      currentTotalMarks: totalMarks,
      targetMarks: draft.targetMarks,
      previousItemMarks: existing?.marks ?? 0,
      nextItemMarks: form.marks,
    });
    if (!budget.ok) {
      const msg = budget.error ?? "Question marks exceed Target marks.";
      setLimitError(msg);
      return { ok: false, error: msg };
    }

    const nextQ: PreviewDraftQuestion = {
      id: existing?.id ?? `dq-${Date.now()}`,
      kind: "CODING",
      title: form.title.trim(),
      topic: form.topic.trim() || "Algorithms",
      difficulty: form.difficulty,
      marks: Math.round(form.marks),
      statement: form.statement.trim(),
      inputFormat: form.inputFormat.trim(),
      outputFormat: form.outputFormat.trim(),
      constraints: form.constraints.trim(),
      cpuTimeMs: Math.round(form.cpuTimeMs),
      wallTimeMs: Math.round(form.wallTimeMs),
      memoryKb: Math.round(form.memoryKb),
      languages: form.languages.map((l) => ({ ...l })),
      tests: form.tests.map((t) => ({ ...t })),
    };

    onDraftChange((prev) => ({
      ...prev,
      questions: existing
        ? prev.questions.map((q) => (q.id === existing.id ? nextQ : q))
        : [...prev.questions, nextQ],
      revision: prev.revision + 1,
      validationState: "IDLE",
      statusMsg: existing
        ? `Updated coding problem "${nextQ.title}" (${nextQ.marks} pts)`
        : `Added coding problem "${nextQ.title}" (${nextQ.marks} pts)`,
    }));
    setEditingCodingId(null);
    setLimitError("");
    setMode("overview");
    return { ok: true };
  }

  function handleUpdateQuestionMarks(questionId: string, rawValue: string) {
    if (isPublished) return;
    const target = draft.questions.find((q) => q.id === questionId);
    if (!target) return;
    const parsed = Number(rawValue);
    const budget = checkMarksBudget({
      currentTotalMarks: totalMarks,
      targetMarks: draft.targetMarks,
      previousItemMarks: target.marks,
      nextItemMarks: parsed,
    });
    if (!budget.ok) {
      setLimitError(budget.error ?? "Marks exceed Target marks.");
      setMarksInputs((prev) => ({ ...prev, [questionId]: String(target.marks) }));
      return;
    }
    const nextMarks = Math.round(parsed);
    onDraftChange((prev) => ({
      ...prev,
      questions: prev.questions.map((q) =>
        q.id === questionId ? { ...q, marks: nextMarks } : q,
      ),
      revision: prev.revision + 1,
      validationState: "IDLE",
      statusMsg: `Updated "${target.title}" to ${nextMarks} pts`,
    }));
    setMarksInputs((prev) => {
      const next = { ...prev };
      delete next[questionId];
      return next;
    });
    setLimitError("");
  }

  function handleUpdateAttachedProjectMarks(project: PreviewProjectDraft, rawValue: string) {
    if (isPublished) return;
    const parsed = Number(rawValue);
    const res = onUpdateProjectMarks(project.id, parsed);
    if (!res.ok) {
      setLimitError(res.error ?? "Marks exceed Target marks.");
      setMarksInputs((prev) => ({
        ...prev,
        [project.id]: String(project.attachedMarks),
      }));
      return;
    }
    setMarksInputs((prev) => {
      const next = { ...prev };
      delete next[project.id];
      return next;
    });
    setLimitError("");
  }

  function handleRemoveQuestion(id: string) {
    if (isPublished) return;
    onDraftChange((prev) => ({
      ...prev,
      questions: prev.questions.filter((q) => q.id !== id),
      revision: prev.revision + 1,
      validationState: "IDLE",
      statusMsg: `Removed question · rev ${prev.revision + 1}`,
    }));
    setLimitError("");
  }

  function handleGenerateAiDraft(e: FormEvent) {
    e.preventDefault();
    if (!canAddCoding) {
      setLimitError(
        `Coding target (${codingCount}/${draft.desiredCoding}) is already full. Increase Desired Coding in Edit settings or remove a coding question to generate another.`,
      );
      return;
    }
    if (remainingMarks <= 0) {
      setLimitError(
        `No marks budget remaining (${totalMarks}/${draft.targetMarks} pts). Lower an existing question's marks or raise Target marks in Edit settings first.`,
      );
      return;
    }
    const allocatedMarks = Math.min(30, remainingMarks);
    const generatedQ: PreviewDraftQuestion = {
      id: `dq-ai-${Date.now()}`,
      kind: "CODING",
      title: "Consistent Hash Ring Rebalancer",
      topic: "Distributed Infrastructure",
      difficulty: "HARD",
      marks: allocatedMarks,
      statement:
        aiPrompt.trim() ||
        "Implement virtual-node consistent hashing supporting addNode, removeNode, and routeKey with minimal key movement.",
      inputFormat: "JSON array of ring operations [[\"ADD\", node], [\"ROUTE\", key]]",
      outputFormat: "Compact JSON array of target shard identifiers per ROUTE operation",
      constraints: "Up to 200 nodes · 100 virtual replicas per node",
      cpuTimeMs: 2000,
      wallTimeMs: 5000,
      memoryKb: 128000,
      languages: [createDefaultLanguageConfig("python")],
      tests: [
        {
          visibility: "SAMPLE",
          input: `[[["ADD","s1"],["ADD","s2"],["ROUTE","user-42"]]]`,
          expectedOutput: `["s1"]`,
          explanation: "Routes key deterministically to the first active shard on the ring.",
          weight: 0,
        },
        {
          visibility: "HIDDEN",
          input: `[[["ADD","s1"],["ADD","s2"],["REMOVE","s1"],["ROUTE","user-42"]]]`,
          expectedOutput: `["s2"]`,
          explanation: "",
          weight: 2,
        },
      ],
    };
    onDraftChange((prev) => ({
      ...prev,
      questions: [...prev.questions, generatedQ],
      revision: prev.revision + 1,
      validationState: "IDLE",
      aiReviewed: false,
      statusMsg: `AI generated 1 coding question (${allocatedMarks} pts) · review required`,
    }));
    setLimitError("");
    setAiExtracted(null);
    setMode("overview");
  }

  return (
    <div className={authoringStyles.assessmentDetailPage}>
      <div className={authoringStyles.breadcrumbBar}>
        <a
          href="/recruiter/assessments"
          className={authoringStyles.breadcrumbLink}
          onClick={(e) => {
            e.preventDefault();
            onNavigate("/recruiter/assessments");
          }}
        >
          ← All assessments
        </a>
        <p className={authoringStyles.resultsLink}>
          <a
            href="/recruiter/assessments/overview/asmt-1"
            onClick={(e) => {
              e.preventDefault();
              onNavigate("/recruiter/assessments/overview/asmt-1");
            }}
          >
            View leaderboard &amp; results →
          </a>
        </p>
      </div>

      <header className={authoringStyles.heading}>
        <div className={authoringStyles.headingMain}>
          <div className={authoringStyles.headingTopRow}>
            <span
              className={`${authoringStyles.badge} ${
                isPublished ? authoringStyles.badgePublished : ""
              }`}
            >
              {draft.state} · version {draft.version} · revision {draft.revision}
            </span>
            <p className={authoringStyles.headingMeta}>
              {draft.org} · {totalQuestionCount}{" "}
              {totalQuestionCount === 1 ? "question" : "questions"} · {draft.duration} min ·{" "}
              {totalMarks}/{draft.targetMarks} pts
            </p>
          </div>
          <h1>{draft.title}</h1>
        </div>
        <span
          aria-live="polite"
          className={`${authoringStyles.headingStatus} ${authoringStyles.headingStatusSaved}`}
        >
          {draft.statusMsg}
        </span>
      </header>

      {isPublished && (
        <div className={authoringStyles.publishedBanner} role="status">
          <span>
            <strong>Version {draft.version} is published and frozen.</strong> Published assessments
            cannot be modified in place so candidates take the exact same version. Create an
            editable v{draft.version + 1} draft to unlock Edit settings and questions.
          </span>
          <button
            type="button"
            className={authoringStyles.button}
            onClick={handleCreateNextEditableVersion}
          >
            Create editable v{draft.version + 1} draft
          </button>
        </div>
      )}

      <div className={authoringStyles.quotaStrip} aria-label="Assessment quotas and marks budget">
        <div
          className={`${authoringStyles.quotaCell} ${
            mcqCount !== draft.desiredMcq ? authoringStyles.quotaCellWarn : ""
          }`}
        >
          <span className={authoringStyles.quotaCellLabel}>MCQs</span>
          <span className={authoringStyles.quotaCellValue}>
            {mcqCount} / {draft.desiredMcq}
          </span>
        </div>
        <div
          className={`${authoringStyles.quotaCell} ${
            codingCount !== draft.desiredCoding ? authoringStyles.quotaCellWarn : ""
          }`}
        >
          <span className={authoringStyles.quotaCellLabel}>Coding</span>
          <span className={authoringStyles.quotaCellValue}>
            {codingCount} / {draft.desiredCoding}
          </span>
        </div>
        <div
          className={`${authoringStyles.quotaCell} ${
            multiFileCount !== draft.desiredMultiFile ? authoringStyles.quotaCellWarn : ""
          }`}
        >
          <span className={authoringStyles.quotaCellLabel}>Multi-file</span>
          <span className={authoringStyles.quotaCellValue}>
            {multiFileCount} / {draft.desiredMultiFile}
          </span>
        </div>
        <div
          className={`${authoringStyles.quotaCell} ${
            totalMarks !== draft.targetMarks ? authoringStyles.quotaCellWarn : ""
          }`}
        >
          <span className={authoringStyles.quotaCellLabel}>Total marks</span>
          <span className={authoringStyles.quotaCellValue}>
            {totalMarks} / {draft.targetMarks} pts
          </span>
        </div>
      </div>

      <div className={authoringStyles.toolbar} role="toolbar" aria-label="Draft editor actions">
        <button
          type="button"
          className={`${authoringStyles.button} ${
            mode === "overview" ? authoringStyles.buttonActive : authoringStyles.secondary
          }`}
          onClick={() => {
            setLimitError("");
            setMode("overview");
          }}
        >
          Questions ({totalQuestionCount})
        </button>
        <button
          type="button"
          disabled={isPublished}
          title={
            isPublished
              ? `Create editable v${draft.version + 1} draft to edit settings`
              : "Edit targets, marks, and timing"
          }
          className={`${authoringStyles.button} ${
            mode === "settings" ? authoringStyles.buttonActive : authoringStyles.secondary
          }`}
          onClick={openSettingsMode}
        >
          Edit settings
        </button>
        <button
          type="button"
          disabled={!canAddMcq}
          title={
            canAddMcq
              ? "Add a multiple-choice question"
              : `MCQ limit reached (${mcqCount}/${draft.desiredMcq}). Increase Desired MCQs in Edit settings or remove an MCQ.`
          }
          className={`${authoringStyles.button} ${
            mode === "MCQ" ? authoringStyles.buttonActive : ""
          }`}
          onClick={() => {
            setLimitError("");
            setMcqMarks(Math.min(20, Math.max(5, remainingMarks || 5)));
            setMode("MCQ");
          }}
        >
          + Add MCQ ({mcqCount}/{draft.desiredMcq})
        </button>
        <button
          type="button"
          disabled={!canAddCoding}
          title={
            canAddCoding
              ? "Add a coding question"
              : `Coding limit reached (${codingCount}/${draft.desiredCoding}). Increase Desired Coding in Edit settings or remove a coding question.`
          }
          className={`${authoringStyles.button} ${
            mode === "CODING" ? authoringStyles.buttonActive : ""
          }`}
          onClick={() => {
            setLimitError("");
            setEditingCodingId(null);
            setMode("CODING");
          }}
        >
          + Add coding ({codingCount}/{draft.desiredCoding})
        </button>
        <button
          type="button"
          className={`${authoringStyles.button} ${authoringStyles.secondary}`}
          onClick={() => onNavigate("/recruiter/assessments/asmt-1/projects")}
        >
          + Multi-file ({multiFileCount}/{draft.desiredMultiFile})
        </button>
        <button
          type="button"
          disabled={isPublished}
          className={`${authoringStyles.button} ${
            mode === "ai-brief" ? authoringStyles.buttonActive : authoringStyles.secondary
          }`}
          onClick={() => {
            setLimitError("");
            setMode("ai-brief");
          }}
        >
          AI brief
        </button>
        <button
          type="button"
          className={`${authoringStyles.button} ${
            mode === "preview" ? authoringStyles.buttonActive : authoringStyles.secondary
          }`}
          onClick={() => {
            setLimitError("");
            setMode("preview");
          }}
        >
          Preview saved draft
        </button>
        <button
          type="button"
          className={`${authoringStyles.button} ${authoringStyles.secondary}`}
          onClick={() => onNavigate("/recruiter/assessments/asmt-1/invitations")}
        >
          Invitations
        </button>
      </div>

      {limitError && (
        <p className={authoringStyles.error} role="alert">
          {limitError}
        </p>
      )}

      <div className={authoringStyles.studioLayout}>
        <div className={authoringStyles.studioMain}>
          {mode === "overview" && (
            <section className={authoringStyles.panel}>
              <div className={authoringStyles.panelHeaderRow}>
                <h2>Saved questions</h2>
                <span className={authoringStyles.small}>
                  Remaining marks budget: {remainingMarks} / {draft.targetMarks} pts
                </span>
              </div>

              {!isPublished && draft.desiredMultiFile > multiFileCount && (
                <div className={authoringStyles.notice} style={{ marginBottom: 14 }}>
                  <div className={authoringStyles.row} style={{ border: 0, padding: 0 }}>
                    <span>
                      <strong>
                        {draft.desiredMultiFile - multiFileCount} multi-file project
                        {draft.desiredMultiFile - multiFileCount === 1 ? "" : "s"} required
                      </strong>{" "}
                      by Edit settings before this draft can validate or publish.
                    </span>
                    <button
                      type="button"
                      className={authoringStyles.button}
                      onClick={() => onNavigate("/recruiter/assessments/asmt-1/projects")}
                    >
                      Open Multi-file studio →
                    </button>
                  </div>
                </div>
              )}

              {totalQuestionCount === 0 ? (
                <p>Add an MCQ, coding question, multi-file project, or generate from an AI brief.</p>
              ) : (
                <div className={authoringStyles.savedList}>
                  {draft.questions.map((item, idx) => {
                    const inputVal = marksInputs[item.id] ?? String(item.marks);
                    const isOpen = expandedId === item.id;
                    const rowIndex = String(idx + 1).padStart(2, "0");
                    return (
                      <article className={authoringStyles.savedRow} key={item.id}>
                        <div className={authoringStyles.savedRowTop}>
                          <span className={authoringStyles.savedIndex}>{rowIndex}</span>
                          <strong className={authoringStyles.savedTitle}>{item.title}</strong>
                          <label className={authoringStyles.savedMarksGroup}>
                            <span>Marks</span>
                            <input
                              type="number"
                              min={1}
                              max={draft.targetMarks}
                              aria-label={`Marks for ${item.title}`}
                              className={`${authoringStyles.input} ${authoringStyles.inlineMarksInput}`}
                              disabled={isPublished}
                              value={inputVal}
                              onChange={(e) =>
                                setMarksInputs((prev) => ({
                                  ...prev,
                                  [item.id]: e.target.value,
                                }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  handleUpdateQuestionMarks(item.id, inputVal);
                                }
                              }}
                            />
                            <span>pts</span>
                            {!isPublished && Number(inputVal) !== item.marks && (
                              <button
                                type="button"
                                className={`${authoringStyles.button} ${authoringStyles.savedApplyBtn}`}
                                onClick={() => handleUpdateQuestionMarks(item.id, inputVal)}
                              >
                                Apply
                              </button>
                            )}
                          </label>
                        </div>

                        <div className={authoringStyles.savedRowBottom}>
                          <p className={authoringStyles.savedMeta}>
                            <span className={authoringStyles.savedKindTag}>{item.kind}</span>
                            <span aria-hidden="true">·</span>
                            <span>{item.topic}</span>
                          </p>
                          <div className={authoringStyles.savedActions}>
                            {item.kind === "CODING" && !isPublished && (
                              <button
                                type="button"
                                className={authoringStyles.savedActionBtn}
                                onClick={() => {
                                  setLimitError("");
                                  setEditingCodingId(item.id);
                                  setMode("CODING");
                                }}
                              >
                                Edit
                              </button>
                            )}
                            <button
                              type="button"
                              className={authoringStyles.savedActionBtn}
                              onClick={() => setExpandedId(isOpen ? null : item.id)}
                            >
                              {isOpen ? "Hide details" : "Inspect"}
                            </button>
                            <button
                              type="button"
                              disabled={isPublished}
                              className={`${authoringStyles.savedActionBtn} ${authoringStyles.savedActionDanger}`}
                              onClick={() => handleRemoveQuestion(item.id)}
                            >
                              Remove
                            </button>
                          </div>
                        </div>

                        {isOpen && (
                          <div className={authoringStyles.savedDetails}>
                            <p style={{ margin: 0, fontSize: 13 }}>{item.statement}</p>
                            {item.kind === "MCQ" && item.options && (
                              <ul className={authoringStyles.list} style={{ margin: 0 }}>
                                {item.options.map((opt, optIdx) => (
                                  <li key={optIdx}>
                                    {opt}
                                    {optIdx === item.correctIdx ? " — [Correct]" : ""}
                                  </li>
                                ))}
                              </ul>
                            )}
                            {item.kind === "CODING" && (
                              <p className={authoringStyles.small} style={{ margin: 0 }}>
                                Constraints: {item.constraints} ·{" "}
                                {(item.languages ?? []).length || 1} language
                                {((item.languages ?? []).length || 1) === 1 ? "" : "s"} ·{" "}
                                {(item.tests ?? []).filter((t) => t.visibility === "SAMPLE").length}{" "}
                                sample /{" "}
                                {(item.tests ?? []).filter((t) => t.visibility === "HIDDEN").length}{" "}
                                hidden test cases
                              </p>
                            )}
                          </div>
                        )}
                      </article>
                    );
                  })}

                  {attachedProjects.map((project, idx) => {
                    const inputVal = marksInputs[project.id] ?? String(project.attachedMarks);
                    const isOpen = expandedId === project.id;
                    const rowIndex = String(draft.questions.length + idx + 1).padStart(2, "0");
                    return (
                      <article className={authoringStyles.savedRow} key={project.id}>
                        <div className={authoringStyles.savedRowTop}>
                          <span className={authoringStyles.savedIndex}>{rowIndex}</span>
                          <strong className={authoringStyles.savedTitle}>{project.title}</strong>
                          <label className={authoringStyles.savedMarksGroup}>
                            <span>Marks</span>
                            <input
                              type="number"
                              min={1}
                              max={draft.targetMarks}
                              aria-label={`Marks for ${project.title}`}
                              className={`${authoringStyles.input} ${authoringStyles.inlineMarksInput}`}
                              disabled={isPublished}
                              value={inputVal}
                              onChange={(e) =>
                                setMarksInputs((prev) => ({
                                  ...prev,
                                  [project.id]: e.target.value,
                                }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  handleUpdateAttachedProjectMarks(project, inputVal);
                                }
                              }}
                            />
                            <span>pts</span>
                            {!isPublished && Number(inputVal) !== project.attachedMarks && (
                              <button
                                type="button"
                                className={`${authoringStyles.button} ${authoringStyles.savedApplyBtn}`}
                                onClick={() =>
                                  handleUpdateAttachedProjectMarks(project, inputVal)
                                }
                              >
                                Apply
                              </button>
                            )}
                          </label>
                        </div>

                        <div className={authoringStyles.savedRowBottom}>
                          <p className={authoringStyles.savedMeta}>
                            <span className={authoringStyles.savedKindTag}>Multi-file project</span>
                            <span aria-hidden="true">·</span>
                            <span>{project.runtimeProfileId}</span>
                            <span aria-hidden="true">·</span>
                            <span>{project.files.length} files</span>
                          </p>
                          <div className={authoringStyles.savedActions}>
                            <button
                              type="button"
                              className={authoringStyles.savedActionBtn}
                              onClick={() => setExpandedId(isOpen ? null : project.id)}
                            >
                              {isOpen ? "Hide details" : "Inspect"}
                            </button>
                            <button
                              type="button"
                              className={authoringStyles.savedActionBtn}
                              onClick={() => onOpenProject(project.id)}
                            >
                              Edit files
                            </button>
                            <button
                              type="button"
                              disabled={isPublished}
                              className={`${authoringStyles.savedActionBtn} ${authoringStyles.savedActionDanger}`}
                              onClick={() => {
                                onDetachProject(project.id);
                                setLimitError("");
                              }}
                            >
                              Remove
                            </button>
                          </div>
                        </div>

                        {isOpen && (
                          <div className={authoringStyles.savedDetails}>
                            <p style={{ margin: 0, fontSize: 13 }}>{project.description}</p>
                            <p className={authoringStyles.small} style={{ margin: 0 }}>
                              Files: {project.files.map((f) => f.path).join(", ")} · Test:{" "}
                              {project.commands.test || "Not configured"}
                            </p>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {mode === "settings" && (
            <form className={authoringStyles.panel} onSubmit={handleSaveSettings}>
              <div className={authoringStyles.panelHeaderRow}>
                <h2>Assessment settings</h2>
                <button type="submit" className={authoringStyles.button}>
                  Save settings
                </button>
              </div>
              <div className={authoringStyles.grid}>
                <div className={authoringStyles.compactField}>
                  <label className={authoringStyles.label} htmlFor="draft-title">
                    Assessment title
                  </label>
                  <input
                    id="draft-title"
                    className={authoringStyles.input}
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    required
                  />
                </div>
                <div className={authoringStyles.compactField}>
                  <label className={authoringStyles.label} htmlFor="draft-role">
                    Job title
                  </label>
                  <input
                    id="draft-role"
                    className={authoringStyles.input}
                    value={editJobTitle}
                    onChange={(e) => setEditJobTitle(e.target.value)}
                  />
                </div>
              </div>

              <div className={authoringStyles.grid}>
                <div className={authoringStyles.compactField}>
                  <label className={authoringStyles.label} htmlFor="draft-duration">
                    Duration (min)
                  </label>
                  <input
                    id="draft-duration"
                    type="number"
                    min={10}
                    max={240}
                    className={authoringStyles.input}
                    value={editDuration}
                    onChange={(e) => setEditDuration(Number(e.target.value))}
                  />
                </div>
                <div className={authoringStyles.compactField}>
                  <label className={authoringStyles.label} htmlFor="draft-marks">
                    Target marks
                  </label>
                  <input
                    id="draft-marks"
                    type="number"
                    min={10}
                    className={authoringStyles.input}
                    value={editTargetMarks}
                    onChange={(e) => setEditTargetMarks(Number(e.target.value))}
                  />
                </div>
              </div>

              <div className={authoringStyles.grid3}>
                <div className={authoringStyles.compactField}>
                  <label className={authoringStyles.label} htmlFor="draft-mcq-count">
                    Desired MCQs
                  </label>
                  <input
                    id="draft-mcq-count"
                    type="number"
                    min={0}
                    className={authoringStyles.input}
                    value={editDesiredMcq}
                    onChange={(e) => setEditDesiredMcq(Number(e.target.value))}
                  />
                </div>
                <div className={authoringStyles.compactField}>
                  <label className={authoringStyles.label} htmlFor="draft-code-count">
                    Desired Coding
                  </label>
                  <input
                    id="draft-code-count"
                    type="number"
                    min={0}
                    className={authoringStyles.input}
                    value={editDesiredCoding}
                    onChange={(e) => setEditDesiredCoding(Number(e.target.value))}
                  />
                </div>
                <div className={authoringStyles.compactField}>
                  <label className={authoringStyles.label} htmlFor="draft-multifile-count">
                    Desired Multi-file
                  </label>
                  <input
                    id="draft-multifile-count"
                    type="number"
                    min={0}
                    className={authoringStyles.input}
                    value={editDesiredMultiFile}
                    onChange={(e) => setEditDesiredMultiFile(Number(e.target.value))}
                  />
                </div>
              </div>

              <div className={authoringStyles.grid}>
                <div className={authoringStyles.compactField}>
                  <label className={authoringStyles.label} htmlFor="draft-visibility">
                    Result visibility
                  </label>
                  <select
                    id="draft-visibility"
                    className={authoringStyles.select}
                    value={editVisibility}
                    onChange={(e) => setEditVisibility(e.target.value)}
                  >
                    <option value="AFTER_GRADING">Show score after grading</option>
                    <option value="RECRUITER_ONLY">Recruiter review only</option>
                  </select>
                </div>
                <div className={authoringStyles.compactField}>
                  <label className={authoringStyles.label} htmlFor="draft-proctor">
                    Proctoring mode
                  </label>
                  <select
                    id="draft-proctor"
                    className={authoringStyles.select}
                    value={editProctorMode}
                    onChange={(e) => setEditProctorMode(e.target.value)}
                  >
                    <option value="STANDARD">Standard browser integrity</option>
                    <option value="STRICT">Strict camera + fullscreen</option>
                    <option value="OFF">Disabled</option>
                  </select>
                </div>
              </div>

              <div className={authoringStyles.compactField}>
                <label className={authoringStyles.label} htmlFor="draft-instructions">
                  Candidate instructions
                </label>
                <textarea
                  id="draft-instructions"
                  className={`${authoringStyles.textarea} ${authoringStyles.compactTextarea}`}
                  value={editInstructions}
                  onChange={(e) => setEditInstructions(e.target.value)}
                />
              </div>
            </form>
          )}

          {mode === "MCQ" && (
            <form className={authoringStyles.panel} onSubmit={handleAddMcq}>
              <div className={authoringStyles.panelHeaderRow}>
                <div>
                  <h2>Add multiple-choice question</h2>
                  <span className={authoringStyles.small}>
                    Remaining marks budget: {remainingMarks} / {draft.targetMarks} pts
                  </span>
                </div>
                <button type="submit" className={authoringStyles.button}>
                  Save MCQ
                </button>
              </div>
              <div className={authoringStyles.grid3}>
                <div className={authoringStyles.compactField}>
                  <label className={authoringStyles.label} htmlFor="mcq-title">
                    Question title
                  </label>
                  <input
                    id="mcq-title"
                    className={authoringStyles.input}
                    placeholder="e.g. CAP Theorem Trade-offs"
                    value={mcqTitle}
                    onChange={(e) => setMcqTitle(e.target.value)}
                    required
                  />
                </div>
                <div className={authoringStyles.compactField}>
                  <label className={authoringStyles.label} htmlFor="mcq-topic">
                    Topic
                  </label>
                  <input
                    id="mcq-topic"
                    className={authoringStyles.input}
                    value={mcqTopic}
                    onChange={(e) => setMcqTopic(e.target.value)}
                  />
                </div>
                <div className={authoringStyles.compactField}>
                  <label className={authoringStyles.label} htmlFor="mcq-marks">
                    Marks (max {remainingMarks} pts)
                  </label>
                  <input
                    id="mcq-marks"
                    type="number"
                    min={1}
                    className={authoringStyles.input}
                    value={mcqMarks}
                    onChange={(e) => setMcqMarks(Number(e.target.value))}
                  />
                </div>
              </div>

              <div className={authoringStyles.compactField}>
                <label className={authoringStyles.label} htmlFor="mcq-stmt">
                  Question statement
                </label>
                <textarea
                  id="mcq-stmt"
                  className={`${authoringStyles.textarea} ${authoringStyles.compactTextarea}`}
                  placeholder="Write a clear technical scenario…"
                  value={mcqStatement}
                  onChange={(e) => setMcqStatement(e.target.value)}
                />
              </div>

              <div className={authoringStyles.optionGrid}>
                {mcqOptions.map((opt, idx) => (
                  <div className={authoringStyles.optionCard} key={idx}>
                    <div className={authoringStyles.optionCardHead}>
                      <strong>Option {String.fromCharCode(65 + idx)}</strong>
                      <label className={authoringStyles.checkLabel}>
                        <input
                          type="radio"
                          name="preview-mcq-key"
                          checked={mcqCorrect === idx}
                          onChange={() => setMcqCorrect(idx)}
                        />
                        Correct key
                      </label>
                    </div>
                    <textarea
                      className={`${authoringStyles.textarea} ${authoringStyles.optionTextarea}`}
                      placeholder={`Answer choice ${String.fromCharCode(65 + idx)}`}
                      value={opt}
                      onChange={(e) =>
                        setMcqOptions((prev) =>
                          prev.map((v, i) => (i === idx ? e.target.value : v)),
                        )
                      }
                    />
                  </div>
                ))}
              </div>
            </form>
          )}

          {mode === "CODING" && (() => {
            const editingQuestion = editingCodingId
              ? draft.questions.find((q) => q.id === editingCodingId) ?? null
              : null;
            const maxAllowedMarks = editingQuestion
              ? remainingMarks + editingQuestion.marks
              : remainingMarks;
            return (
              <PreviewCodingQuestionForm
                key={editingQuestion?.id ?? `new-coding-${draft.revision}`}
                editingQuestion={editingQuestion}
                maxAllowedMarks={maxAllowedMarks}
                targetMarks={draft.targetMarks}
                readOnly={isPublished}
                onSave={handleSaveCoding}
                onCancel={() => {
                  setEditingCodingId(null);
                  setLimitError("");
                  setMode("overview");
                }}
              />
            );
          })()}

          {mode === "ai-brief" && (
            <form className={authoringStyles.panel} onSubmit={handleGenerateAiDraft}>
              <div className={authoringStyles.panelHeaderRow}>
                <div>
                  <h2>AI assessment brief &amp; voice</h2>
                  <span className={authoringStyles.small}>
                    Speak or type requirements · remaining marks budget: {remainingMarks} /{" "}
                    {draft.targetMarks} pts
                  </span>
                </div>
                <button
                  type="button"
                  aria-pressed={voice.listening}
                  className={`${authoringStyles.button} ${
                    voice.listening
                      ? authoringStyles.voiceActiveBtn
                      : authoringStyles.secondary
                  }`}
                  onClick={voice.toggleVoiceInput}
                >
                  {voice.listening ? "⏹ Stop speaking" : "🎙 Speak brief"}
                </button>
              </div>

              {voice.listening && (
                <div className={authoringStyles.aiReviewNotice} role="status" style={{ marginBottom: 12 }}>
                  <strong>Listening ({voice.voiceLanguage})…</strong>{" "}
                  {voice.interimTranscript || "Speak your assessment brief aloud."}
                </div>
              )}

              {voice.voiceError && (
                <div className={authoringStyles.aiReviewError} role="alert" style={{ marginBottom: 12 }}>
                  {voice.voiceError}
                </div>
              )}

              <div className={authoringStyles.compactField}>
                <label className={authoringStyles.label} htmlFor="ai-brief-text">
                  Role brief &amp; evaluation goals
                </label>
                <textarea
                  id="ai-brief-text"
                  className={`${authoringStyles.textarea} ${authoringStyles.compactTextarea}`}
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                />
              </div>

              {aiExtracted && (
                <div className={authoringStyles.notice} role="status" style={{ marginBottom: 12 }}>
                  {aiExtracted}
                </div>
              )}

              <div className={authoringStyles.inlineToolbar}>
                <div className={authoringStyles.inlineField}>
                  <label className={authoringStyles.label} htmlFor="ai-lang">
                    Voice language
                  </label>
                  <select
                    id="ai-lang"
                    className={authoringStyles.select}
                    value={voice.voiceLanguage}
                    onChange={(e) => voice.setVoiceLanguage(e.target.value)}
                    disabled={voice.listening}
                  >
                    {VOICE_BRIEF_LANGUAGES.map(([code, label]) => (
                      <option key={code} value={code}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className={authoringStyles.actionsInline}>
                  <button
                    type="button"
                    className={`${authoringStyles.button} ${authoringStyles.secondary}`}
                    onClick={() =>
                      setAiExtracted(
                        `Extracted (${voice.voiceLanguage}): 1 coding task (~${Math.min(
                          30,
                          remainingMarks || 30,
                        )} pts) for ${draft.jobTitle}.`,
                      )
                    }
                  >
                    Extract brief
                  </button>
                  <button type="submit" className={authoringStyles.button}>
                    Generate question into draft →
                  </button>
                </div>
              </div>
            </form>
          )}

          {mode === "preview" && (
            <SavedDraftPreviewList
              draft={draft}
              attachedProjects={attachedProjects}
              totalMarks={totalMarks}
            />
          )}

          {isPublished && onInvitationsChange && (
            <InvitationsPreview
              embedded
              invitations={invitations}
              onInvitationsChange={onInvitationsChange}
              publishedVersions={[]}
              lockedVersion={{
                assessmentId: "draft-active",
                title: draft.title,
                version: draft.version,
                organizationName: draft.org,
                durationMinutes: draft.duration,
                targetMarks: `${draft.targetMarks}.00`,
              }}
              onNavigate={onNavigate}
            />
          )}
        </div>

        <aside className={authoringStyles.studioRail} aria-label="Validation and publication controls">
          <section className={validationStyles.panel}>
            <div className={validationStyles.head}>
              <h2 className={validationStyles.title}>Validate &amp; publish</h2>
              <span
                className={`${validationStyles.statusChip} ${
                  isPublished || (draft.validationState === "PASSED" && validation.valid)
                    ? validationStyles.statusGood
                    : !validation.valid
                      ? validationStyles.statusBad
                      : ""
                }`}
              >
                {isPublished
                  ? `Published v${draft.version}`
                  : !validation.valid
                    ? `${validation.issues.length} blocker${
                        validation.issues.length === 1 ? "" : "s"
                      }`
                    : draft.validationState === "PASSED"
                      ? "Passed"
                      : "Not validated"}
              </span>
            </div>

            <p className={validationStyles.meta}>
              Revision {draft.revision} · {mcqCount}/{draft.desiredMcq} MCQ · {codingCount}/
              {draft.desiredCoding} Coding · {multiFileCount}/{draft.desiredMultiFile} Multi-file ·{" "}
              {totalMarks}/{draft.targetMarks} pts
            </p>

            {validation.issues.length > 0 && (
              <ul className={validationStyles.issues} aria-label="Question quota warnings">
                {validation.issues.map((issue) => (
                  <li key={issue} className={validationStyles.issue}>
                    {issue}
                  </li>
                ))}
              </ul>
            )}

            {draft.validationState === "PASSED" && validation.valid && (
              <div className={validationStyles.cases}>
                <strong className={validationStyles.casesValue}>14 / 14</strong>
                <span className={validationStyles.casesLabel}>Reference checks passed</span>
              </div>
            )}

            <details className={validationStyles.intro}>
              <summary>Validation checks for this revision</summary>
              <p>
                Verifies exact MCQ/Coding/Multi-file targets, total marks equal to Target marks (
                {draft.targetMarks} pts), MCQ answer keys, and deterministic reference suites before
                freezing version {draft.version}.
              </p>
            </details>

            <div className={validationStyles.actions}>
              <button
                type="button"
                className={`${validationStyles.button} ${
                  draft.validationState === "PASSED" && validation.valid
                    ? validationStyles.buttonSecondary
                    : ""
                }`}
                disabled={isPublished || !validation.valid}
                onClick={() => {
                  if (isPublished || !validation.valid) return;
                  onDraftChange((prev) => ({
                    ...prev,
                    validationState: "PASSED",
                    statusMsg: `Revision ${prev.revision} passed validation (14/14 checks)`,
                  }));
                }}
              >
                {draft.validationState === "PASSED" && validation.valid
                  ? `Re-validate revision ${draft.revision}`
                  : `Validate revision ${draft.revision}`}
              </button>

              <button
                type="button"
                className={validationStyles.button}
                disabled={isPublished || draft.validationState !== "PASSED" || !validation.valid}
                onClick={() => {
                  if (isPublished || draft.validationState !== "PASSED" || !validation.valid) {
                    return;
                  }
                  onDraftChange((prev) => ({
                    ...prev,
                    state: "PUBLISHED",
                    statusMsg: `Published version ${prev.version} · frozen for candidates`,
                  }));
                  setMode("overview");
                }}
              >
                {isPublished
                  ? `Published · Version ${draft.version} frozen`
                  : `Publish version ${draft.version}`}
              </button>

              {isPublished && (
                <button
                  type="button"
                  className={`${validationStyles.button} ${validationStyles.buttonSecondary}`}
                  onClick={handleCreateNextEditableVersion}
                >
                  Create editable v{draft.version + 1} draft
                </button>
              )}
            </div>
          </section>

          {!draft.aiReviewed && !isPublished && (
            <section className={authoringStyles.aiReviewPanel}>
              <div className={authoringStyles.aiReviewHead}>
                <h2 className={authoringStyles.aiReviewTitle}>Review AI-generated content</h2>
                <span className={authoringStyles.aiReviewChip}>Needs review</span>
              </div>
              <p className={authoringStyles.aiReviewText}>
                Confirm you reviewed the generated question statement, constraints, and test suite
                before publishing this revision.
              </p>
              <div className={authoringStyles.aiReviewActions}>
                <button
                  type="button"
                  className={authoringStyles.aiReviewButton}
                  onClick={() =>
                    onDraftChange((prev) => ({
                      ...prev,
                      aiReviewed: true,
                      statusMsg: "AI-generated content marked reviewed",
                    }))
                  }
                >
                  I reviewed the generated assessment
                </button>
              </div>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}

type PreviewCandidateSeed = LeaderboardCandidate & {
  email: string;
  runtimeLabel: string;
  staticSummary: {
    question: number;
    language: "python" | "javascript";
    lines: number;
    functions: number;
    maxNesting: number;
    parseErrors: number;
  };
};

const SAMPLE_LEADERBOARD_CANDIDATES: PreviewCandidateSeed[] = [
  {
    attemptId: "att-marcus",
    candidateName: "Marcus Chen",
    email: "m.chen@systems.dev",
    attemptState: "SUBMITTED",
    gradeState: "COMPLETED",
    totalMarks: "94.00",
    maximumMarks: "100.00",
    runtimeLabel: "64 ms total (Q1 28 ms · Q2 36 ms)",
    questions: [
      {
        itemId: "coding-1",
        kind: "CODING",
        cases: [
          { state: "PASSED", time: "0.012" },
          { state: "PASSED", time: "0.016" },
        ],
      },
      {
        itemId: "coding-2",
        kind: "CODING",
        cases: [
          { state: "PASSED", time: "0.017" },
          { state: "PASSED", time: "0.019" },
        ],
      },
    ],
    staticSummary: {
      question: 1,
      language: "javascript",
      lines: 34,
      functions: 3,
      maxNesting: 2,
      parseErrors: 0,
    },
  },
  {
    attemptId: "att-priya",
    candidateName: "Priya Nair",
    email: "priya.nair@devmail.io",
    attemptState: "SUBMITTED",
    gradeState: "COMPLETED",
    totalMarks: "96.00",
    maximumMarks: "100.00",
    runtimeLabel: "102 ms total (Q1 44 ms · Q2 58 ms)",
    questions: [
      {
        itemId: "coding-1",
        kind: "CODING",
        cases: [
          { state: "PASSED", time: "0.020" },
          { state: "PASSED", time: "0.024" },
        ],
      },
      {
        itemId: "coding-2",
        kind: "CODING",
        cases: [
          { state: "PASSED", time: "0.028" },
          { state: "PASSED", time: "0.030" },
        ],
      },
    ],
    staticSummary: {
      question: 1,
      language: "python",
      lines: 41,
      functions: 4,
      maxNesting: 2,
      parseErrors: 0,
    },
  },
  {
    attemptId: "att-elena",
    candidateName: "Elena Rostova",
    email: "elena@rostova.eng",
    attemptState: "SUBMITTED",
    gradeState: "COMPLETED",
    totalMarks: "90.00",
    maximumMarks: "100.00",
    runtimeLabel: "71 ms total (Q1 31 ms · Q2 40 ms)",
    questions: [
      {
        itemId: "coding-1",
        kind: "CODING",
        cases: [
          { state: "PASSED", time: "0.014" },
          { state: "PASSED", time: "0.017" },
        ],
      },
      {
        itemId: "coding-2",
        kind: "CODING",
        cases: [
          { state: "PASSED", time: "0.019" },
          { state: "PASSED", time: "0.021" },
        ],
      },
    ],
    staticSummary: {
      question: 1,
      language: "javascript",
      lines: 38,
      functions: 3,
      maxNesting: 3,
      parseErrors: 0,
    },
  },
  {
    attemptId: "att-devon",
    candidateName: "Devon Brooks",
    email: "devon.brooks@cloud.org",
    attemptState: "SUBMITTED",
    gradeState: "COMPLETED",
    totalMarks: "84.00",
    maximumMarks: "100.00",
    runtimeLabel: "116 ms total (Q1 52 ms · Q2 64 ms)",
    questions: [
      {
        itemId: "coding-1",
        kind: "CODING",
        cases: [
          { state: "PASSED", time: "0.025" },
          { state: "PASSED", time: "0.027" },
        ],
      },
      {
        itemId: "coding-2",
        kind: "CODING",
        cases: [
          { state: "PASSED", time: "0.031" },
          { state: "PASSED", time: "0.033" },
        ],
      },
    ],
    staticSummary: {
      question: 1,
      language: "python",
      lines: 52,
      functions: 5,
      maxNesting: 3,
      parseErrors: 0,
    },
  },
  {
    attemptId: "att-aisha",
    candidateName: "Aisha Patel",
    email: "aisha.patel@infra.co",
    attemptState: "SUBMITTED",
    gradeState: "COMPLETED",
    totalMarks: "72.00",
    maximumMarks: "100.00",
    runtimeLabel: "Q1 35 ms · Q2 failed hidden test",
    questions: [
      {
        itemId: "coding-1",
        kind: "CODING",
        cases: [
          { state: "PASSED", time: "0.016" },
          { state: "PASSED", time: "0.019" },
        ],
      },
      {
        itemId: "coding-2",
        kind: "CODING",
        cases: [
          { state: "PASSED", time: "0.024" },
          { state: "FAILED", time: "0.041" },
        ],
      },
    ],
    staticSummary: {
      question: 1,
      language: "javascript",
      lines: 47,
      functions: 4,
      maxNesting: 4,
      parseErrors: 0,
    },
  },
];

type PreviewOverride = {
  score: string;
  reason: string;
  changedBy: string;
};

function previewCsvCell(value: string | number | null) {
  let text = value === null ? "" : String(value);
  if (/^[\s\u0000-\u001f]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export function LeaderboardPreview({
  onNavigate,
}: {
  onNavigate: (href: string) => boolean;
}) {
  const [rubricVersion, setRubricVersion] = useState(1);
  const [appliedWeights, setAppliedWeights] = useState<{
    correctnessWeight: number;
    runtimeWeight: number;
  }>({
    correctnessWeight: DEFAULT_RUBRIC.correctnessWeight,
    runtimeWeight: DEFAULT_RUBRIC.runtimeWeight,
  });
  const [correctnessInput, setCorrectnessInput] = useState(
    String(DEFAULT_RUBRIC.correctnessWeight),
  );
  const [runtimeInput, setRuntimeInput] = useState(String(DEFAULT_RUBRIC.runtimeWeight));
  const [sortOrder, setSortOrder] = useState<LeaderboardSortOrder>("desc");
  const [overrides, setOverrides] = useState<Record<string, PreviewOverride>>({});
  const [editingAttempt, setEditingAttempt] = useState<string | null>(null);
  const [overrideScore, setOverrideScore] = useState("");
  const [overrideReason, setOverrideReason] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const candidatesWithOverrides: LeaderboardCandidate[] = SAMPLE_LEADERBOARD_CANDIDATES.map(
    (candidate) => ({
      ...candidate,
      overrideScore: overrides[candidate.attemptId]?.score ?? null,
    }),
  );

  const computed = scoreLeaderboard(candidatesWithOverrides, appliedWeights);
  const sortedRows = sortLeaderboardRows(computed.rows, sortOrder);

  const tieCounts = new Map<number, number>();
  for (const row of computed.rows) {
    if (row.tieGroup !== null) {
      tieCounts.set(row.tieGroup, (tieCounts.get(row.tieGroup) ?? 0) + 1);
    }
  }

  const candidateMetaById = new Map(
    SAMPLE_LEADERBOARD_CANDIDATES.map((candidate) => [candidate.attemptId, candidate]),
  );

  function saveRubric(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const cw = Number(correctnessInput);
    const rw = Number(runtimeInput);
    if (!Number.isInteger(cw) || !Number.isInteger(rw) || cw < 0 || rw < 0 || cw + rw !== 100) {
      setError("Leaderboard weights must be non-negative integers totaling 100.");
      setNotice("");
      return;
    }
    const nextVersion = rubricVersion + 1;
    setAppliedWeights({ correctnessWeight: cw, runtimeWeight: rw });
    setRubricVersion(nextVersion);
    setOverrides({});
    setEditingAttempt(null);
    setError("");
    setNotice(
      `Saved rubric version ${nextVersion} (${cw}% correctness / ${rw}% runtime) and recalculated candidate ranks.`,
    );
  }

  function saveOverride(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingAttempt) return;
    const numeric = Number(overrideScore);
    if (!Number.isFinite(numeric) || numeric < 0 || numeric > 100) {
      setError("Override score must be between 0 and 100.");
      return;
    }
    if (overrideReason.trim().length < 5) {
      setError("Provide an audit reason of at least 5 characters.");
      return;
    }
    setOverrides((prev) => ({
      ...prev,
      [editingAttempt]: {
        score: numeric.toFixed(2),
        reason: overrideReason.trim(),
        changedBy: "Ananya Rao",
      },
    }));
    setEditingAttempt(null);
    setOverrideReason("");
    setError("");
    setNotice("Score override saved and audit logged for this rubric version.");
  }

  function exportCsv() {
    const header = [
      "Rank",
      "Candidate",
      "Correctness %",
      "Runtime %",
      "Final score %",
      "Grade state",
      "Override",
    ];
    const lines = sortedRows.map((row) => [
      row.rank,
      row.candidateName,
      row.correctnessScore,
      row.runtimeScore,
      row.score,
      row.gradeState ?? "AWAITING_FINAL_GRADE",
      row.overridden ? "Yes" : "No",
    ]);
    const csv = [header, ...lines]
      .map((line) => line.map(previewCsvCell).join(","))
      .join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "codebench-leaderboard.csv";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className={lbStyles.wrap}>
      <header className={lbStyles.header}>
        <div>
          <p className={lbStyles.eyebrow}>Deterministic Assessment Ranking</p>
          <h1>Backend Systems Leaderboard</h1>
        </div>

        <div className={lbStyles.actions}>
          <label className={lbStyles.sortControl}>
            Sort by marks
            <select
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value === "asc" ? "asc" : "desc")}
            >
              <option value="desc">Highest to lowest</option>
              <option value="asc">Lowest to highest</option>
            </select>
          </label>
          <button type="button" onClick={exportCsv}>
            ⬇ Export CSV
          </button>
          <button type="button" onClick={() => onNavigate("/recruiter/assessments")}>
            ← All assessments
          </button>
        </div>
      </header>

      <form className={lbStyles.rubric} onSubmit={saveRubric}>
        <div className={lbStyles.rubricFields}>
          <span className={lbStyles.rubricTag}>Rubric v{rubricVersion}</span>
          <label>
            Correctness %
            <input
              type="number"
              min="0"
              max="100"
              step="1"
              value={correctnessInput}
              onChange={(e) => setCorrectnessInput(e.target.value)}
              required
            />
          </label>
          <label>
            Runtime %
            <input
              type="number"
              min="0"
              max="100"
              step="1"
              value={runtimeInput}
              onChange={(e) => setRuntimeInput(e.target.value)}
              required
            />
          </label>
        </div>
        <button type="submit">Save weights (must total 100)</button>
      </form>

      {error && (
        <p className={lbStyles.error} role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className={lbStyles.notice} role="status">
          {notice}
        </p>
      )}

      <div className={lbStyles.tableWrap}>
        <table className={lbStyles.table}>
          <thead>
            <tr>
              <th>Rank</th>
              <th>Candidate</th>
              <th>Correctness</th>
              <th>Runtime</th>
              <th>Score</th>
              <th>Evaluation</th>
              <th>Static metrics</th>
              <th>Review</th>
            </tr>
          </thead>
          <tbody>
            {sortedRows.map((row) => {
              const meta = candidateMetaById.get(row.attemptId);
              const activeOverride = overrides[row.attemptId];
              return (
                <tr key={row.attemptId}>
                  <td className={lbStyles.rankCell}>
                    {row.rank === null ? (
                      "—"
                    ) : (
                      <>
                        {row.rank}
                        {row.tieGroup !== null && (tieCounts.get(row.tieGroup) ?? 0) > 1 && (
                          <span className={lbStyles.tieBadge}>tie</span>
                        )}
                      </>
                    )}
                  </td>
                  <td>
                    <strong>{row.candidateName}</strong>
                    {meta && <span className={lbStyles.overrideMeta}>{meta.email}</span>}
                  </td>
                  <td className={lbStyles.scoreCell}>
                    {row.correctnessScore === null ? "—" : `${row.correctnessScore.toFixed(2)}%`}
                    {meta && (
                      <span className={lbStyles.overrideMeta}>
                        {meta.totalMarks} / {meta.maximumMarks} pts
                      </span>
                    )}
                  </td>
                  <td>
                    {row.runtimeScore === null ? (
                      <span className={lbStyles.scorePending}>Not available</span>
                    ) : (
                      <span className={lbStyles.scoreCell}>{row.runtimeScore.toFixed(2)}%</span>
                    )}
                    {meta && <span className={lbStyles.overrideMeta}>{meta.runtimeLabel}</span>}
                  </td>
                  <td className={row.score === null ? lbStyles.scorePending : lbStyles.scoreCell}>
                    {row.score === null ? "Awaiting grade" : `${row.score.toFixed(2)}%`}
                  </td>
                  <td>{row.gradeState ?? "Awaiting final grade"}</td>
                  <td>
                    {meta && (
                      <ul className={lbStyles.metricList}>
                        <li>
                          <strong>
                            Question {meta.staticSummary.question} · {meta.staticSummary.language} ·
                            completed
                          </strong>
                          <span>
                            {meta.staticSummary.lines} lines · {meta.staticSummary.functions}{" "}
                            functions · nesting {meta.staticSummary.maxNesting} · parse errors{" "}
                            {meta.staticSummary.parseErrors}
                          </span>
                        </li>
                      </ul>
                    )}
                  </td>
                  <td>
                    {row.gradeState === "COMPLETED" && row.score !== null && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingAttempt(
                            editingAttempt === row.attemptId ? null : row.attemptId,
                          );
                          setOverrideScore(row.score!.toFixed(2));
                          setOverrideReason("");
                        }}
                      >
                        {row.overridden ? "Adjust override" : "Override score"}
                      </button>
                    )}
                    {activeOverride && (
                      <small className={lbStyles.overrideMeta}>
                        {activeOverride.changedBy}: {activeOverride.reason}
                      </small>
                    )}
                    {editingAttempt === row.attemptId && (
                      <form className={lbStyles.overrideForm} onSubmit={saveOverride}>
                        <label>
                          New score
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.01"
                            value={overrideScore}
                            onChange={(e) => setOverrideScore(e.target.value)}
                            required
                          />
                        </label>
                        <label>
                          Reason
                          <textarea
                            minLength={5}
                            maxLength={1000}
                            value={overrideReason}
                            onChange={(e) => setOverrideReason(e.target.value)}
                            required
                          />
                        </label>
                        <button type="submit">Save audited override</button>
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <details className={lbStyles.policy}>
        <summary>How these scores and ranks are calculated</summary>
        <ul>
          <li>
            Correctness is the ratio of verified marks earned to maximum marks across all graded
            questions.
          </li>
          <li>
            Runtime compares each candidate&apos;s total passing execution time per coding question
            against the fastest verified passing submission (fastest = 100%, proportionally scaled).
          </li>
          <li>
            Final score is weighted by the active rubric ({appliedWeights.correctnessWeight}%
            correctness + {appliedWeights.runtimeWeight}% runtime). Scores within 2.00 points share
            a tie group and rank.
          </li>
          <li>
            Static code metrics are advisory only and never alter automated scores or rankings.
          </li>
          <li>
            Manual overrides replace only the final score and apply to the current rubric version;
            updating rubric weights recalculates fresh rankings.
          </li>
        </ul>
      </details>
    </div>
  );
}

export function AdminPreview() {
  const [requests, setRequests] = useState([
    {
      id: "req-1",
      userName: "Rohan Deshmukh",
      userEmail: "rohan@northstar.ai",
      organizationName: "Northstar Systems",
      createdAt: "Dec 09, 2026",
    },
    {
      id: "req-2",
      userName: "Claire Moreau",
      userEmail: "claire@atelier-dev.io",
      organizationName: "Kestrel Software",
      createdAt: "Dec 10, 2026",
    },
  ]);
  const [orgs, setOrgs] = useState(["Kestrel Software", "Pinewood Tech", "Northstar Systems"]);
  const [newOrg, setNewOrg] = useState("");
  const [grantOrg, setGrantOrg] = useState("Kestrel Software");
  const [grantEmail, setGrantEmail] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  function resolveRequest(id: string, action: "Approved" | "Dismissed") {
    const target = requests.find((r) => r.id === id);
    setRequests((prev) => prev.filter((r) => r.id !== id));
    if (target) {
      setFeedback(
        `${action} recruiter access request for ${target.userName} (${target.organizationName}) in preview.`
      );
    }
  }

  function handleCreateOrg(e: FormEvent) {
    e.preventDefault();
    const cleaned = newOrg.trim();
    if (!cleaned) return;
    setOrgs((prev) => [cleaned, ...prev]);
    setNewOrg("");
    setFeedback(`Created organization "${cleaned}" in preview.`);
  }

  function handleGrant(e: FormEvent) {
    e.preventDefault();
    const cleaned = grantEmail.trim();
    if (!cleaned) return;
    setGrantEmail("");
    setFeedback(`Granted recruiter access for ${cleaned} in ${grantOrg} (preview).`);
  }

  return (
    <div className={adminStyles.wrap}>
      <header className={adminStyles.head}>
        <p className={adminStyles.eyebrow}>Platform administration</p>
        <h1 className={adminStyles.title}>Keep access deliberate and accountable.</h1>
      </header>

      <section className={adminStyles.kpiGrid} aria-label="Administration summary">
        <article className={`${adminStyles.kpiCard} ${adminStyles.kpiCardHighlight}`}>
          <span className={adminStyles.kpiLabel}>Active organizations</span>
          <strong className={adminStyles.kpiValue}>{orgs.length.toString().padStart(2, "0")}</strong>
          <span className={adminStyles.kpiDetail}>{orgs.length} total (0 disabled)</span>
        </article>
        <article className={adminStyles.kpiCard}>
          <span className={adminStyles.kpiLabel}>Active recruiter grants</span>
          <strong className={adminStyles.kpiValue}>09</strong>
          <span className={adminStyles.kpiDetail}>Active organization memberships</span>
        </article>
        <article className={adminStyles.kpiCard}>
          <span className={adminStyles.kpiLabel}>Registered users</span>
          <strong className={adminStyles.kpiValue}>64</strong>
          <span className={adminStyles.kpiDetail}>0 disabled accounts</span>
        </article>
        <article
          className={`${adminStyles.kpiCard} ${
            requests.length > 0 ? adminStyles.kpiCardHighlight : ""
          }`}
        >
          <span className={adminStyles.kpiLabel}>Pending requests</span>
          <strong className={adminStyles.kpiValue}>
            {requests.length.toString().padStart(2, "0")}
          </strong>
          <span className={adminStyles.kpiDetail}>Awaiting recruiter access review</span>
        </article>
      </section>

      {feedback && (
        <div className={adminStyles.feedback}>
          <p className={adminStyles.success} role="status">
            {feedback}
          </p>
        </div>
      )}

      <div className={adminStyles.adminWorkbench}>
        <aside className={adminStyles.adminRail} aria-label="Quick administration actions">
          <div className={adminStyles.formsGrid}>
            <section className={adminStyles.card}>
              <div className={adminStyles.cardHead}>
                <h3>Create organization</h3>
                <p>Isolate assessments, invitations, and recruiter permissions.</p>
              </div>
              <form className={adminStyles.form} onSubmit={handleCreateOrg}>
                <div className={adminStyles.field}>
                  <label className={adminStyles.label} htmlFor="preview-org-name">
                    Organization name
                  </label>
                  <input
                    id="preview-org-name"
                    className={adminStyles.input}
                    placeholder="e.g. Acme Engineering"
                    value={newOrg}
                    onChange={(e) => setNewOrg(e.target.value)}
                    required
                  />
                </div>
                <div className={adminStyles.formFooter}>
                  <button type="submit" className={adminStyles.button}>
                    Create organization
                  </button>
                </div>
              </form>
            </section>

            <section className={adminStyles.card}>
              <div className={adminStyles.cardHead}>
                <h3>Grant recruiter access</h3>
                <p>Grant access to a registered account.</p>
              </div>
              <form className={adminStyles.form} onSubmit={handleGrant}>
                <div className={adminStyles.field}>
                  <label className={adminStyles.label} htmlFor="preview-grant-org">
                    Organization
                  </label>
                  <select
                    id="preview-grant-org"
                    className={adminStyles.select}
                    value={grantOrg}
                    onChange={(e) => setGrantOrg(e.target.value)}
                  >
                    {orgs.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                </div>
                <div className={adminStyles.field}>
                  <label className={adminStyles.label} htmlFor="preview-grant-email">
                    Registered email
                  </label>
                  <input
                    id="preview-grant-email"
                    type="email"
                    className={adminStyles.input}
                    placeholder="recruiter@company.com"
                    value={grantEmail}
                    onChange={(e) => setGrantEmail(e.target.value)}
                    required
                  />
                </div>
                <div className={adminStyles.formFooter}>
                  <button type="submit" className={adminStyles.button}>
                    Grant recruiter access
                  </button>
                </div>
              </form>
            </section>
          </div>
        </aside>

        <div className={adminStyles.adminMain}>
          <section className={adminStyles.panel} aria-label="Pending recruiter access requests">
            <div className={adminStyles.panelHead}>
              <div>
                <h2>Pending recruiter requests</h2>
                <p>Review users requesting organization recruiter privileges.</p>
              </div>
              <span className={adminStyles.countBadge}>{requests.length} pending</span>
            </div>

            {requests.length === 0 ? (
              <p className={previewStyles.examMetaCopy}>No pending recruiter access requests.</p>
            ) : (
              <ul className={adminStyles.memberList}>
                {requests.map((req) => (
                  <li key={req.id} className={adminStyles.memberRow}>
                    <div className={adminStyles.memberLeft}>
                      <span className={adminStyles.avatar} aria-hidden="true">
                        {req.userName
                          .split(" ")
                          .map((p) => p[0])
                          .join("")
                          .slice(0, 2)}
                      </span>
                      <div>
                        <strong>{req.userName}</strong>
                        <div className={previewStyles.examMetaCopy}>
                          {req.userEmail} · Requested {req.organizationName} · {req.createdAt}
                        </div>
                      </div>
                    </div>
                    <div className={adminStyles.rowActions}>
                      <button
                        type="button"
                        className={adminStyles.approveButton}
                        onClick={() => resolveRequest(req.id, "Approved")}
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        className={adminStyles.secondaryButton}
                        onClick={() => resolveRequest(req.id, "Dismissed")}
                      >
                        Dismiss
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
