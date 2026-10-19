import { notFound } from "next/navigation";
import Portal from "@/components/auth/portal";
import AuthorResults from "@/components/grading/author-results";
import { requirePageUser } from "@/lib/server/auth";
import { getDraft } from "@/lib/server/authoring";
import { ApiError, uuidPattern } from "@/lib/server/http";
export const dynamic = "force-dynamic";
export default async function ResultsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requirePageUser(),
    { id } = await params;
  if (!uuidPattern.test(id)) notFound();
  try {
    await getDraft(user, id);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  }
  return (
    <Portal user={user} title="Assessment results">
      <p>
        <a href={`/recruiter/assessments/${id}`}>Back to assessment</a>
      </p>
      <AuthorResults versionId={id} />
    </Portal>
  );
}
