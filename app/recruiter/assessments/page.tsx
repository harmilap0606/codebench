import { Suspense } from "react";
import { redirect } from "next/navigation";
import CandidateShell from "@/components/candidate-v2/shell";
import AssessmentsLibrary from "@/components/recruiter-v2/assessments-library";
import { mapAssessments } from "@/components/recruiter-v2/types";
import { requirePageUser } from "@/lib/server/auth";
import { listAssessments } from "@/lib/server/authoring";

export const dynamic = "force-dynamic";

// The previous page is kept as page.old.txt (restore by renaming it to page.tsx).
export default async function AssessmentListPage() {
  const user = await requirePageUser();
  if (user.platformRole !== "ADMIN" && !user.memberships.length) {
    redirect("/candidate");
  }

  const rawAssessments = await listAssessments(user);
  const assessments = mapAssessments(rawAssessments);

  return (
    <CandidateShell user={user}>
      {/* Suspense required because AssessmentsLibrary uses useSearchParams() */}
      <Suspense>
        <AssessmentsLibrary
          isAdmin={user.platformRole === "ADMIN"}
          assessments={assessments}
        />
      </Suspense>
    </CandidateShell>
  );
}
