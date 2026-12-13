"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import "@/components/landing-v2/landing-theme.css";
import TopBar from "@/components/candidate-v2/top-bar";
import CandidateDashboard, { type AssignmentRow } from "@/components/candidate-v2/dashboard";
import RecruiterDashboard from "@/components/recruiter-v2/dashboard";
import AssessmentsLibrary from "@/components/recruiter-v2/assessments-library";
import PracticeHub from "@/components/practice/practice-hub";
import AccountSettings from "@/components/auth/account-settings";
import ThemeToggle from "@/components/landing-v2/theme-toggle";
import { BrandMark } from "@/components/landing-v2/logo";
import type { PublicUser } from "@/lib/auth/contracts";
import type { RecruiterAssessmentItem } from "@/components/recruiter-v2/types";
import {
  mapHrefToPreviewTab,
  PREVIEW_TABS,
  resolvePreviewTab,
  TAB_TO_PATH,
  type PreviewTab,
} from "@/lib/ui/preview-routes";
import { checkMarksBudget } from "@/lib/ui/preview-draft-validation";
import {
  createInitialPreviewDraft,
  createInitialPreviewProjects,
  type PreviewDraftState,
  type PreviewProjectDraft,
} from "@/lib/ui/preview-draft-store";
import {
  INITIAL_PREVIEW_INVITATIONS,
  type PreviewInvitation,
} from "@/lib/invitations/preview-invitations";
import {
  AdminPreview,
  CandidateResultPreview,
  CreateAssessmentPreview,
  DraftEditorPreview,
  ExamWorkspacePreview,
  LeaderboardPreview,
} from "./extra-previews";
import MultiFileProjectPreview from "./multifile-project-preview";
import InvitationsPreview, {
  type PublishedVersionOption,
} from "./invitations-preview";
import VsCodeEditor from "./vscode-editor";
import shellStyles from "@/components/candidate-v2/shell.module.css";
import assignStyles from "@/components/candidate-v2/assignment.module.css";
import editorStyles from "@/components/practice/free-practice-editor.module.css";
import styles from "./theme-preview.module.css";

const PREVIEW_USER: PublicUser = {
  id: "preview-user",
  name: "Ananya Rao",
  email: "ananya.rao@kestrel.dev",
  platformRole: "ADMIN",
  emailVerified: true,
  memberships: [
    {
      id: "mem-1",
      organizationId: "org-kestrel",
      organizationName: "Kestrel Software",
    },
  ],
};

const SAMPLE_ASSIGNMENTS: AssignmentRow[] = [
  {
    id: "preview-1",
    title: "Backend Systems Assessment",
    organization: "Kestrel Software",
    version: 2,
    minutes: 45,
    marks: "100.00",
    attemptId: "att-1",
    attemptState: "IN_PROGRESS",
  },
  {
    id: "preview-2",
    title: "Distributed Cache & Rate Limiting",
    organization: "Kestrel Software",
    version: 1,
    minutes: 60,
    marks: "120.00",
    attemptId: null,
    attemptState: null,
  },
  {
    id: "preview-3",
    title: "Frontend State & Accessibility",
    organization: "Pinewood Tech",
    version: 3,
    minutes: 40,
    marks: "80.00",
    attemptId: "att-3",
    attemptState: "SUBMITTED",
  },
];

const SAMPLE_ASSESSMENTS: RecruiterAssessmentItem[] = [
  {
    id: "asmt-1",
    organizationId: "org-kestrel",
    organizationName: "Kestrel Software",
    versions: [
      {
        id: "ver-1",
        title: "Backend Systems Assessment",
        jobTitle: "Senior Backend Engineer",
        state: "PUBLISHED",
        version: 2,
        durationMinutes: 45,
        targetMarks: "100.00",
        publishedAt: "Nov 14, 2026",
        updatedAt: "Nov 28, 2026",
        questionCount: 4,
        invitationCount: 18,
        attemptCount: 12,
      },
    ],
  },
  {
    id: "asmt-2",
    organizationId: "org-kestrel",
    organizationName: "Kestrel Software",
    versions: [
      {
        id: "ver-2",
        title: "Full-Stack TypeScript Project",
        jobTitle: "Product Engineer",
        state: "DRAFT",
        version: 1,
        durationMinutes: 60,
        targetMarks: "100.00",
        publishedAt: null,
        updatedAt: "Dec 04, 2026",
        questionCount: 3,
        invitationCount: 0,
        attemptCount: 0,
      },
    ],
  },
  {
    id: "asmt-3",
    organizationId: "org-pinewood",
    organizationName: "Pinewood Tech",
    versions: [
      {
        id: "ver-3",
        title: "Data Structures & Algorithms",
        jobTitle: "Software Engineer II",
        state: "PUBLISHED",
        version: 1,
        durationMinutes: 50,
        targetMarks: "80.00",
        publishedAt: "Oct 22, 2026",
        updatedAt: "Nov 10, 2026",
        questionCount: 5,
        invitationCount: 24,
        attemptCount: 19,
      },
    ],
  },
];

// Preview tabs and path overrides are centralized in lib/ui/preview-routes.ts.

const STARTER_CODE: Record<"python" | "javascript", string> = {
  python: `# Return indices of the two numbers that add up to target
def two_sum(nums: list[int], target: int) -> list[int]:
    seen: dict[int, int] = {}
    for index, value in enumerate(nums):
        complement = target - value
        if complement in seen:
            return [seen[complement], index]
        seen[value] = index
    return []


if __name__ == "__main__":
    print(two_sum([2, 7, 11, 15], 9))
`,
  javascript: `// Return indices of the two numbers that add up to target
function twoSum(nums, target) {
  const seen = new Map();
  for (let i = 0; i < nums.length; i += 1) {
    const complement = target - nums[i];
    if (seen.has(complement)) {
      return [seen.get(complement), i];
    }
    seen.set(nums[i], i);
  }
  return [];
}

console.log(twoSum([2, 7, 11, 15], 9));
`,
};

const iconProps = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.9,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

function AssignmentDetailsPreview({ onNavigate }: { onNavigate: (href: string) => boolean }) {
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <div>
      <a
        href="/candidate"
        className={assignStyles.back}
        onClick={event => {
          event.preventDefault();
          onNavigate("/candidate");
        }}
      >
        <span aria-hidden="true">←</span> Your assignments
      </a>

      <header className={assignStyles.head}>
        <p className={assignStyles.eyebrow}>Accepted assessment · Kestrel Software</p>
        <h1>Distributed Cache &amp; Rate Limiting</h1>
        <span className={assignStyles.version}>Published version 1</span>
      </header>

      <div className={assignStyles.layout}>
        <div className={assignStyles.main}>
          <section className={assignStyles.stats} aria-label="Assessment details">
            <article className={assignStyles.stat}>
              <span className={assignStyles.statLabel}>Time limit</span>
              <strong className={assignStyles.statValue}>
                60<small> min</small>
              </strong>
              <span className={assignStyles.statDetail}>
                The server timer continues if you leave this page
              </span>
            </article>
            <article className={assignStyles.stat}>
              <span className={assignStyles.statLabel}>Maximum marks</span>
              <strong className={assignStyles.statValue}>120.00</strong>
              <span className={assignStyles.statDetail}>
                Scoring follows the published assessment rules
              </span>
            </article>
          </section>

          <section className={assignStyles.panel}>
            <h2>Before you begin</h2>
            <p className={assignStyles.panelSub}>
              Take a moment to check the assessment conditions.
            </p>
            <dl className={assignStyles.details}>
              <div>
                <dt>
                  <svg width="18" height="18" viewBox="0 0 24 24" {...iconProps}>
                    <rect x="3" y="5" width="18" height="16" rx="2" />
                    <path d="M3 10h18M8 3v4M16 3v4" />
                  </svg>
                  Opens (UTC)
                </dt>
                <dd>Dec 01, 2026 · 09:00</dd>
              </div>
              <div>
                <dt>
                  <svg width="18" height="18" viewBox="0 0 24 24" {...iconProps}>
                    <rect x="3" y="5" width="18" height="16" rx="2" />
                    <path d="M3 10h18M8 3v4M16 3v4M10 14l4 4M14 14l-4 4" />
                  </svg>
                  Closes (UTC)
                </dt>
                <dd>Dec 15, 2026 · 23:59</dd>
              </div>
              <div>
                <dt>
                  <svg width="18" height="18" viewBox="0 0 24 24" {...iconProps}>
                    <path d="M8 7l-5 5 5 5M16 7l5 5-5 5" />
                  </svg>
                  Languages
                </dt>
                <dd className={assignStyles.langs}>
                  <span>Python</span>
                  <span>JavaScript</span>
                </dd>
              </div>
              <div>
                <dt>
                  <svg width="18" height="18" viewBox="0 0 24 24" {...iconProps}>
                    <circle cx="12" cy="12" r="9" />
                    <path d="M10 9l2-1.5V16" />
                  </svg>
                  Attempts
                </dt>
                <dd>One per published version</dd>
              </div>
            </dl>
          </section>
        </div>

        <aside className={assignStyles.side}>
          <div className={assignStyles.startCard}>
            <span className={assignStyles.startTag}>Ready to start</span>
            <h2>Start when ready</h2>
            <p>
              Starting creates your single authorized attempt for this assessment version and begins
              the server countdown immediately.
            </p>
            {notice && <p className={assignStyles.error}>{notice}</p>}
            <button
              type="button"
              className={assignStyles.startButton}
              onClick={() =>
                setNotice(
                  "Preview mode — connect PostgreSQL and sign in to start a timed assessment attempt."
                )
              }
            >
              Start assessment →
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}

function PracticeWorkspacePreview({ onNavigate }: { onNavigate: (href: string) => boolean }) {
  const [language, setLanguage] = useState<"python" | "javascript">("python");
  const [drafts, setDrafts] = useState(STARTER_CODE);
  const [stdin, setStdin] = useState("2 7 11 15\n9");
  const [output, setOutput] = useState("Run your code to see its output here.");
  const [saveState, setSaveState] = useState("Saved locally in preview");

  function handleLanguageChange(next: "python" | "javascript") {
    setLanguage(next);
    setSaveState("Switched draft");
  }

  function handleCodeChange(value: string) {
    setDrafts(current => ({ ...current, [language]: value }));
    setSaveState("Draft updated locally");
  }

  return (
    <div className={styles.workspaceFrame}>
      <header className={editorStyles.topBar}>
        <div className={editorStyles.topLeft}>
          <a
            className={editorStyles.brandLink}
            href="/candidate"
            onClick={event => {
              event.preventDefault();
              onNavigate("/candidate");
            }}
          >
            <BrandMark size={28} animate={false} />
            <span>CodeBench</span>
          </a>
          <div className={editorStyles.titleGroup}>
            <h1>Practice code editor</h1>
          </div>
        </div>
        <div className={editorStyles.topRight}>
          <a
            href="/practice"
            className={editorStyles.backLink}
            onClick={event => {
              event.preventDefault();
              onNavigate("/practice");
            }}
          >
            ← Practice
          </a>
        </div>
      </header>

      <div className={editorStyles.main}>
        <div className={editorStyles.workspace}>
          <section className={editorStyles.panel} aria-label="Code editor">
            <div className={editorStyles.toolbar}>
              <div className={editorStyles.langGroup}>
                <label className={editorStyles.langLabel} htmlFor="preview-practice-language">
                  Language
                </label>
                <select
                  id="preview-practice-language"
                  className={editorStyles.language}
                  value={language}
                  onChange={event =>
                    handleLanguageChange(event.target.value as "python" | "javascript")
                  }
                >
                  <option value="python">Python</option>
                  <option value="javascript">JavaScript</option>
                </select>
              </div>
              <span className={`${editorStyles.saveStatus} ${editorStyles.saveStatusSaved}`}>
                {saveState}
              </span>
            </div>

            <div className={editorStyles.editor}>
              <VsCodeEditor
                value={drafts[language]}
                onChange={handleCodeChange}
                language={language}
                filename={language === "python" ? "two_sum.py" : "two_sum.js"}
                ariaLabel="Practice code editor"
                minHeight={430}
              />
            </div>

            <div className={editorStyles.actions}>
              <button
                type="button"
                className={editorStyles.runButton}
                onClick={() =>
                  setOutput(
                    "Preview mode: connect PostgreSQL + Judge0 and sign in to execute code inside the isolated sandbox."
                  )
                }
              >
                Run code
              </button>
            </div>
          </section>

          <div className={editorStyles.sideColumn}>
            <section className={editorStyles.sidePanel} aria-label="Standard input">
              <div className={editorStyles.sideHead}>
                <label htmlFor="preview-practice-stdin">Standard input (stdin)</label>
              </div>
              <textarea
                id="preview-practice-stdin"
                className={editorStyles.stdin}
                value={stdin}
                onChange={event => setStdin(event.target.value)}
                placeholder="Optional input passed to your program…"
              />
            </section>

            <section className={editorStyles.sidePanel} aria-label="Run output" aria-live="polite">
              <div className={editorStyles.sideHead}>
                <h2>Output</h2>
                <div className={editorStyles.metricsRow}>
                  <span className={editorStyles.metricChip}>{language}</span>
                </div>
              </div>
              <pre className={editorStyles.output}>{output}</pre>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function ThemePreviewGallery({
  initialTab = "candidate",
}: {
  initialTab?: PreviewTab;
}) {
  const [tab, setTab] = useState<PreviewTab>(initialTab);
  const [previewDraft, setPreviewDraft] = useState<PreviewDraftState>(() =>
    createInitialPreviewDraft(),
  );
  const [previewProjects, setPreviewProjects] = useState<PreviewProjectDraft[]>(() =>
    createInitialPreviewProjects(),
  );
  const [activeProjectId, setActiveProjectId] = useState<string>("proj-1");
  const [previewInvitations, setPreviewInvitations] = useState<PreviewInvitation[]>(
    () => INITIAL_PREVIEW_INVITATIONS,
  );

  const attachedProjects = previewProjects.filter((p) => p.attachedPosition !== null);
  const currentDraftMarks =
    previewDraft.questions.reduce((sum, q) => sum + q.marks, 0) +
    attachedProjects.reduce((sum, p) => sum + p.attachedMarks, 0);

  const publishedVersions: PublishedVersionOption[] = [
    ...(previewDraft.state === "PUBLISHED"
      ? [
          {
            assessmentId: "draft-active",
            title: previewDraft.title,
            version: previewDraft.version,
            organizationName: previewDraft.org,
            durationMinutes: previewDraft.duration,
            targetMarks: `${previewDraft.targetMarks}.00`,
          },
        ]
      : []),
    ...SAMPLE_ASSESSMENTS.flatMap((assessment) =>
      assessment.versions
        .filter((v) => v.state === "PUBLISHED")
        .map((v) => ({
          assessmentId: assessment.id,
          title: v.title,
          version: v.version,
          organizationName: assessment.organizationName,
          durationMinutes: v.durationMinutes,
          targetMarks: v.targetMarks,
        })),
    ),
  ];

  function handleAttachOrUpdateProject(projectId: string, rawMarks: number) {
    if (previewDraft.state === "PUBLISHED") {
      return {
        ok: false,
        error:
          "Published version is frozen. Create an editable next version in Draft Editor first.",
      };
    }
    const target = previewProjects.find((p) => p.id === projectId);
    if (!target) {
      return { ok: false, error: "Project not found." };
    }
    const alreadyAttached = target.attachedPosition !== null;
    if (!alreadyAttached && attachedProjects.length >= previewDraft.desiredMultiFile) {
      return {
        ok: false,
        error: `Multi-file quota reached (${attachedProjects.length}/${previewDraft.desiredMultiFile}). Increase Desired Multi-file in Draft Editor → Edit settings first.`,
      };
    }
    const budget = checkMarksBudget({
      currentTotalMarks: currentDraftMarks,
      targetMarks: previewDraft.targetMarks,
      previousItemMarks: alreadyAttached ? target.attachedMarks : 0,
      nextItemMarks: rawMarks,
    });
    if (!budget.ok) {
      return { ok: false, error: budget.error ?? "Marks exceed Target marks." };
    }
    const nextMarks = Math.round(rawMarks);
    setPreviewProjects((prev) =>
      prev.map((item) =>
        item.id === projectId
          ? {
              ...item,
              attachedPosition: item.attachedPosition ?? attachedProjects.length + 4,
              attachedMarks: nextMarks,
              revision: item.revision + 1,
            }
          : item,
      ),
    );
    setPreviewDraft((prev) => ({
      ...prev,
      revision: prev.revision + 1,
      validationState: "IDLE",
      statusMsg: alreadyAttached
        ? `Updated multi-file · ${nextMarks} pts`
        : `Attached multi-file · ${nextMarks} pts`,
    }));
    return {
      ok: true,
      message: alreadyAttached
        ? `Updated "${target.title}" to ${nextMarks} pts in Draft Editor.`
        : `Attached "${target.title}" (${nextMarks} pts). It now appears under Draft Editor → Saved questions.`,
    };
  }

  function handleDetachProject(projectId: string) {
    const target = previewProjects.find((p) => p.id === projectId);
    setPreviewProjects((prev) =>
      prev.map((item) =>
        item.id === projectId ? { ...item, attachedPosition: null } : item,
      ),
    );
    setPreviewDraft((prev) => ({
      ...prev,
      revision: prev.revision + 1,
      validationState: "IDLE",
      statusMsg: target ? `Removed multi-file · rev ${prev.revision + 1}` : "Removed multi-file",
    }));
  }

  function handleOpenProject(projectId: string) {
    setActiveProjectId(projectId);
    switchTab("projects");
  }

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    const syncFromUrl = () => {
      const params = new URLSearchParams(window.location.search);
      const requested = params.get("tab");
      if (requested) {
        setTab(resolvePreviewTab(requested));
      }
    };
    syncFromUrl();
    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
  }, []);

  function switchTab(next: PreviewTab) {
    setTab(next);
    if (typeof window !== "undefined") {
      try {
        const url = new URL(window.location.href);
        url.searchParams.set("tab", next);
        window.history.pushState(null, "", url.toString());
      } catch {
        // Ignore history restrictions in sandboxed frames; React state already updated.
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  function handlePreviewNav(href: string): boolean {
    const mapped = mapHrefToPreviewTab(href);
    if (!mapped) return false;
    switchTab(mapped);
    return true;
  }

  const isFullscreenWorkspace = tab === "workspace" || tab === "exam";
  const ribbonTabs = PREVIEW_TABS.filter(item => item.id !== "candidate");

  return (
    <div className={`cb-landing ${shellStyles.page}`}>
      <div className={styles.previewRibbon}>
        <div className={styles.previewInner}>
          <div className={styles.previewTopRow}>
            <span className={styles.previewLabel}>Workspace preview</span>
            <div className={styles.previewRight}>
              <Link href="/" className={styles.previewLink}>
                Landing
              </Link>
              <Link href="/login" className={styles.previewLink}>
                Sign in
              </Link>
              <Link href="/register" className={styles.previewLink}>
                Sign up
              </Link>
              <ThemeToggle />
            </div>
          </div>

          <div className={styles.previewTabs} role="tablist" aria-label="Previewed pages">
            {ribbonTabs.map((item, idx) => {
              const prev = idx > 0 ? ribbonTabs[idx - 1] : null;
              const showDivider = prev !== null && prev.group !== item.group;
              return (
                <span key={item.id} className={styles.previewTabItem}>
                  {showDivider && <span className={styles.previewDivider} aria-hidden="true" />}
                  <a
                    href={`/theme-preview?tab=${item.id}`}
                    role="tab"
                    aria-selected={tab === item.id}
                    className={`${styles.previewTab} ${tab === item.id ? styles.previewTabActive : ""}`}
                    onClick={event => {
                      if (
                        event.button !== 0 ||
                        event.metaKey ||
                        event.ctrlKey ||
                        event.shiftKey ||
                        event.altKey
                      ) {
                        return;
                      }
                      event.preventDefault();
                      switchTab(item.id);
                    }}
                  >
                    {item.label}
                  </a>
                </span>
              );
            })}
          </div>
        </div>
      </div>

      {!isFullscreenWorkspace && (
        <TopBar
          user={PREVIEW_USER}
          picture={null}
          activePathOverride={TAB_TO_PATH[tab]}
          onNavigate={handlePreviewNav}
        />
      )}

      {tab === "workspace" ? (
        <PracticeWorkspacePreview onNavigate={handlePreviewNav} />
      ) : tab === "exam" ? (
        <ExamWorkspacePreview onNavigate={handlePreviewNav} />
      ) : (
        <main className={shellStyles.content}>
          {tab === "candidate" && (
            <CandidateDashboard
              name={PREVIEW_USER.name}
              assignments={SAMPLE_ASSIGNMENTS}
              onNavigate={handlePreviewNav}
            />
          )}

          {tab === "assignment" && <AssignmentDetailsPreview onNavigate={handlePreviewNav} />}

          {tab === "results" && <CandidateResultPreview onNavigate={handlePreviewNav} />}

          {tab === "practice" && <PracticeHub onNavigate={handlePreviewNav} />}

          {tab === "recruiter" && (
            <RecruiterDashboard
              name={PREVIEW_USER.name}
              isAdmin={false}
              memberships={PREVIEW_USER.memberships}
              assessments={SAMPLE_ASSESSMENTS}
              onNavigate={handlePreviewNav}
            />
          )}

          {tab === "library" && (
            <Suspense fallback={null}>
              <AssessmentsLibrary
                isAdmin={false}
                assessments={SAMPLE_ASSESSMENTS}
                onNavigate={handlePreviewNav}
              />
            </Suspense>
          )}

          {tab === "create" && (
            <CreateAssessmentPreview
              onNavigate={handlePreviewNav}
              onCreateDraft={seed => {
                setPreviewDraft(createInitialPreviewDraft(seed));
                setPreviewProjects(createInitialPreviewProjects());
                switchTab("draft");
              }}
            />
          )}

          {tab === "draft" && (
            <DraftEditorPreview
              draft={previewDraft}
              onDraftChange={setPreviewDraft}
              attachedProjects={attachedProjects}
              onUpdateProjectMarks={handleAttachOrUpdateProject}
              onDetachProject={handleDetachProject}
              onOpenProject={handleOpenProject}
              invitations={previewInvitations}
              onInvitationsChange={setPreviewInvitations}
              onNavigate={handlePreviewNav}
            />
          )}

          {tab === "projects" && (
            <MultiFileProjectPreview
              onNavigate={handlePreviewNav}
              projects={previewProjects}
              onProjectsChange={updater => {
                setPreviewProjects(updater);
                setPreviewDraft(prev => ({
                  ...prev,
                  validationState: "IDLE",
                }));
              }}
              activeProjectId={activeProjectId}
              onSelectProjectId={setActiveProjectId}
              draftContext={{
                title: previewDraft.title,
                state: previewDraft.state,
                targetMarks: previewDraft.targetMarks,
                currentDraftMarks,
                desiredMultiFile: previewDraft.desiredMultiFile,
                onAttachOrUpdate: handleAttachOrUpdateProject,
                onDetach: handleDetachProject,
              }}
            />
          )}

          {tab === "invitations" && (
            <InvitationsPreview
              invitations={previewInvitations}
              onInvitationsChange={setPreviewInvitations}
              publishedVersions={publishedVersions}
              onNavigate={handlePreviewNav}
            />
          )}

          {tab === "leaderboard" && <LeaderboardPreview onNavigate={handlePreviewNav} />}

          {tab === "admin" && <AdminPreview />}

          {tab === "settings" && (
            <AccountSettings
              initialName={PREVIEW_USER.name}
              email={PREVIEW_USER.email}
              previewMode
            />
          )}
        </main>
      )}
    </div>
  );
}
