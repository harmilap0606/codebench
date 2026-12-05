import CandidateShell from "@/components/candidate-v2/shell";
import Dashboard from "@/components/candidate-v2/dashboard";
import { requirePageUser } from "@/lib/server/auth";
import { candidateAssignments } from "@/lib/server/invitations";

export const dynamic = "force-dynamic";

type Assignment = Awaited<ReturnType<typeof candidateAssignments>>[number];

// The previous page is kept as page.old.txt (restore by renaming it to page.tsx).
export default async function CandidatePage() {
  const user = await requirePageUser();
  const assignments = await candidateAssignments(user);

  return <CandidateShell user={user}>
    <Dashboard
      name={user.name}
      assignments={assignments.map((assignment: Assignment) => ({
        id: assignment.id,
        title: assignment.assessmentVersion.title,
        organization: assignment.assessmentVersion.assessment.organization.name,
        version: assignment.assessmentVersion.version,
        minutes: assignment.assessmentVersion.durationMinutes,
        marks: assignment.assessmentVersion.targetMarks.toFixed(2),
        attemptId: assignment.attempt?.id ?? null,
        attemptState: assignment.attempt?.state ?? null,
      }))}
    />
  </CandidateShell>;
}
