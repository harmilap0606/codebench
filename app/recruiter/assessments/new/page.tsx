import { redirect } from "next/navigation";
import Portal from "@/components/auth/portal";
import CreateForm from "@/components/authoring/create-form";
import { requirePageUser } from "@/lib/server/auth";
import { authoringOrganizations } from "@/lib/server/authoring";
export const dynamic = "force-dynamic";
export default async function NewAssessmentPage() {
  const user = await requirePageUser(); if (user.platformRole === "ADMIN") redirect("/recruiter/assessments"); if (!user.memberships.length) redirect("/candidate");
  const organizations = await authoringOrganizations(user);
  return <Portal user={user} title="Create assessment draft">{organizations.length ? <CreateForm organizations={organizations}/> : <p>No active organization is available. An administrator must create an organization and grant recruiter access.</p>}</Portal>;
}
