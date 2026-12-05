import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import CandidateShell from "@/components/candidate-v2/shell";
import ProjectDraftList from "@/components/project-assessments/project-draft-list";
import styles from "@/components/project-assessments/project-assessments.module.css";
import { requirePageUser } from "@/lib/server/auth";
import { getDraft } from "@/lib/server/authoring";
import { ApiError, uuidPattern } from "@/lib/server/http";
import { listProjectDrafts } from "@/lib/server/project-assessments/drafts";

export const dynamic = "force-dynamic";

export default async function ProjectDraftsPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePageUser();
  if (user.platformRole !== "ADMIN" && !user.memberships.length) redirect("/candidate");
  const { id } = await params;
  if (!uuidPattern.test(id)) notFound();
  try {
    const [assessment, projects] = await Promise.all([getDraft(user, id), listProjectDrafts(user, id)]);
    return <CandidateShell user={user}><main className={styles.page}>
      <Link className={styles.back} href={`/recruiter/assessments/${id}`}>← Back to assessment</Link>
      <header className={styles.pageHeader}><div><p className={styles.eyebrow}>Assessment version {assessment.version} · {assessment.state}</p><h1>Project questions</h1><p>Author multi-file coding projects for <strong>{assessment.settings.title}</strong>.</p></div></header>
      <ProjectDraftList assessmentVersionId={id} assessmentRevision={projects.revision} initial={projects.drafts} canCreate={user.platformRole !== "ADMIN"} />
    </main></CandidateShell>;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
}
