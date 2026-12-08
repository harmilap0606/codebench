export type RecruiterVersionItem = {
  id: string;
  title: string;
  jobTitle: string;
  state: "DRAFT" | "PUBLISHED";
  version: number;
  durationMinutes: number;
  targetMarks: string;
  publishedAt: string | null;
  updatedAt: string;
  questionCount: number;
  invitationCount: number;
  attemptCount: number;
};

export type RecruiterAssessmentItem = {
  id: string;
  organizationId: string;
  organizationName: string;
  versions: RecruiterVersionItem[];
};

export type RecruiterMembershipItem = {
  id: string;
  organizationId: string;
  organizationName: string;
};

type RawAssessment = {
  id: string;
  organization: { id: string; name: string };
  versions: Array<{
    id: string;
    title: string;
    jobTitle: string;
    state: "DRAFT" | "PUBLISHED";
    version: number;
    durationMinutes: number;
    targetMarks: { toFixed(digits?: number): string };
    publishedAt: Date | null;
    updatedAt: Date;
    _count: { items: number; invitations: number; attempts: number };
  }>;
};

export function mapAssessments(rows: RawAssessment[]): RecruiterAssessmentItem[] {
  return rows.map((a) => ({
    id: a.id,
    organizationId: a.organization.id,
    organizationName: a.organization.name,
    versions: a.versions.map((v) => ({
      id: v.id,
      title: v.title,
      jobTitle: v.jobTitle,
      state: v.state,
      version: v.version,
      durationMinutes: v.durationMinutes,
      targetMarks: v.targetMarks.toFixed(2),
      publishedAt: v.publishedAt
        ? v.publishedAt.toLocaleDateString("en-US", {
            year: "numeric",
            month: "short",
            day: "numeric",
          })
        : null,
      updatedAt: v.updatedAt.toLocaleDateString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
      }),
      questionCount: v._count.items,
      invitationCount: v._count.invitations,
      attemptCount: v._count.attempts,
    })),
  }));
}

