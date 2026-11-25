import { redirect } from "next/navigation";
import CandidateShell from "@/components/candidate-v2/shell";
import RecruiterDashboard from "@/components/recruiter-v2/dashboard";
import { mapAssessments } from "@/components/recruiter-v2/types";
import { requirePageUser } from "@/lib/server/auth";
import { listAssessments } from "@/lib/server/authoring";

export const dynamic = "force-dynamic";

// The previous page is kept as page.old.txt (restore by renaming it to page.tsx).
export default async function RecruiterPage() {
  const user = await requirePageUser();
  if (!user.memberships.length) {
    redirect(user.platformRole === "ADMIN" ? "/admin" : "/candidate");
  }

  const rawAssessments = await listAssessments(user);
  const assessments = mapAssessments(rawAssessments);

  return (
    <CandidateShell user={user}>
      <RecruiterDashboard
        name={user.name}
        isAdmin={user.platformRole === "ADMIN"}
        memberships={user.memberships.map((m) => ({
          id: m.id,
          organizationId: m.organizationId,
          organizationName: m.organizationName,
        }))}
        assessments={assessments}
      />
    </CandidateShell>
  );
}
