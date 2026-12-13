export type PreviewTab =
  | "candidate"
  | "assignment"
  | "exam"
  | "results"
  | "practice"
  | "workspace"
  | "recruiter"
  | "library"
  | "create"
  | "draft"
  | "projects"
  | "invitations"
  | "leaderboard"
  | "admin"
  | "settings";

export type PreviewTabMeta = {
  id: PreviewTab;
  label: string;
  group: "Candidate" | "Practice" | "Recruiter" | "Account";
};

export const PREVIEW_TABS: PreviewTabMeta[] = [
  { id: "candidate", label: "Candidate", group: "Candidate" },
  { id: "assignment", label: "Assignment", group: "Candidate" },
  { id: "exam", label: "Exam IDE", group: "Candidate" },
  { id: "results", label: "My Results", group: "Candidate" },
  { id: "practice", label: "Practice", group: "Practice" },
  { id: "workspace", label: "Practice IDE", group: "Practice" },
  { id: "recruiter", label: "Recruiter", group: "Recruiter" },
  { id: "library", label: "Assessments", group: "Recruiter" },
  { id: "create", label: "New Exam", group: "Recruiter" },
  { id: "draft", label: "Draft Editor", group: "Recruiter" },
  { id: "projects", label: "Multi-file", group: "Recruiter" },
  { id: "invitations", label: "Invitations", group: "Recruiter" },
  { id: "leaderboard", label: "Leaderboard", group: "Recruiter" },
  { id: "admin", label: "Admin", group: "Account" },
  { id: "settings", label: "Settings", group: "Account" },
];

export const TAB_TO_PATH: Record<PreviewTab, string> = {
  candidate: "/candidate",
  assignment: "/candidate",
  exam: "/candidate",
  results: "/candidate",
  practice: "/practice",
  workspace: "/practice",
  recruiter: "/recruiter",
  library: "/recruiter/assessments",
  create: "/recruiter/assessments",
  draft: "/recruiter/assessments",
  projects: "/recruiter/assessments",
  invitations: "/recruiter/assessments",
  leaderboard: "/recruiter/assessments",
  admin: "/admin",
  settings: "/settings",
};

const VALID_TABS = new Set<string>(PREVIEW_TABS.map((t) => t.id));

export function resolvePreviewTab(raw: string | null | undefined): PreviewTab {
  if (raw && VALID_TABS.has(raw)) {
    return raw as PreviewTab;
  }
  return "candidate";
}

export function mapHrefToPreviewTab(href: string): PreviewTab | null {
  if (
    href === "/" ||
    href === "/login" ||
    href === "/register" ||
    href === "/forgot-password"
  ) {
    return null;
  }

  if (href.startsWith("/practice/workspace")) return "workspace";
  if (href.startsWith("/practice")) return "practice";
  if (href.startsWith("/settings")) return "settings";
  if (href.startsWith("/admin")) return "admin";

  if (href.startsWith("/candidate/assignments")) return "assignment";
  if (href.startsWith("/candidate/attempts")) {
    if (href.includes("att-3") || href.includes("result")) return "results";
    return "exam";
  }
  if (href.startsWith("/candidate") || href.startsWith("/dashboard")) return "candidate";

  if (href.startsWith("/recruiter/assessments/new")) return "create";
  if (href.includes("/invitations")) return "invitations";
  if (
    href.includes("/projects") ||
    href.startsWith("/recruiter/project-drafts")
  ) {
    return "projects";
  }
  if (
    href.includes("/leaderboard") ||
    href.includes("/results") ||
    href.startsWith("/recruiter/assessments/overview")
  ) {
    return "leaderboard";
  }
  if (/^\/recruiter\/assessments\/[^/?#]+/.test(href)) return "draft";
  if (href.startsWith("/recruiter/assessments")) return "library";
  if (href.startsWith("/recruiter")) return "recruiter";

  return null;
}
