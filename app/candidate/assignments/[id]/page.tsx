import { notFound } from "next/navigation";
import CandidateShell from "@/components/candidate-v2/shell";
import AssignmentView from "@/components/candidate-v2/assignment-view";
import { requirePageUser } from "@/lib/server/auth";
import { candidateAssessment } from "@/lib/server/invitations";
import { ApiError, uuidPattern } from "@/lib/server/http";
import { assessmentLanguageCatalog, type AssessmentLanguage } from "@/lib/assessment-languages";

export const dynamic = "force-dynamic";

const utc = (date: Date) => date.toLocaleString("en-US", { timeZone: "UTC" });

// The previous page is kept as page.old.txt (restore by renaming it to page.tsx).
export default async function AssignmentPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePageUser();
  const { id } = await params;
  if (!uuidPattern.test(id)) notFound();

  let data;
  try {
    data = await candidateAssessment(user, id);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }

  return <CandidateShell user={user}>
    <AssignmentView
      invitationId={id}
      title={data.assessment.title}
      organization={data.organization}
      version={data.version}
      minutes={data.assessment.durationMinutes}
      marks={String(data.assessment.totalMarks)}
      opensAt={data.opensAt ? utc(data.opensAt) : null}
      closesAt={data.closesAt ? utc(data.closesAt) : null}
      languages={data.assessment.supportedLanguages.map((language: AssessmentLanguage) => assessmentLanguageCatalog[language].label)}
    />
  </CandidateShell>;
}
