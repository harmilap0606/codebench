import { redirect } from "next/navigation";
import CandidateShell from "@/components/candidate-v2/shell";
import CreateForm from "@/components/authoring/create-form";
import { requirePageUser } from "@/lib/server/auth";
import { authoringOrganizations } from "@/lib/server/authoring";
export const dynamic = "force-dynamic";
export default async function NewAssessmentPage() {
  const user = await requirePageUser();
  if (user.platformRole === "ADMIN") redirect("/recruiter/assessments");
  if (!user.memberships.length) redirect("/candidate");
  const organizations = await authoringOrganizations(user);
  return (
    <CandidateShell user={user}>
      {organizations.length ? (
        <CreateForm organizations={organizations} />
      ) : (
        <p style={{ padding: "32px", color: "var(--text-soft)" }}>
          No active organization is available. An administrator must create an
          organization and grant recruiter access.
        </p>
      )}
    </CandidateShell>
  );
}
