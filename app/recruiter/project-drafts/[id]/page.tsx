import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import CandidateShell from "@/components/candidate-v2/shell";
import ProjectDraftEditor from "@/components/project-assessments/project-draft-editor";
import { requirePageUser } from "@/lib/server/auth";
import { ApiError, uuidPattern } from "@/lib/server/http";
import { getProjectDraft } from "@/lib/server/project-assessments/drafts";

export const dynamic = "force-dynamic";

export default async function ProjectDraftPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePageUser();
  if (user.platformRole !== "ADMIN" && !user.memberships.length) redirect("/candidate");
  const { id } = await params;
  if (!uuidPattern.test(id)) notFound();
  try {
    const draft = await getProjectDraft(user, id);
    return <CandidateShell user={user}><main className="projectPage">
      <Link className="projectBack" href={`/recruiter/assessments/${draft.assessmentVersionId}/projects`}>← All project questions</Link>
      <ProjectDraftEditor initial={draft} readOnly={user.platformRole === "ADMIN"} />
    </main></CandidateShell>;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
}
