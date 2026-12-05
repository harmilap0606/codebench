import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import CandidateShell from "@/components/candidate-v2/shell";
import DraftEditor from "@/components/authoring/draft-editor";
import { requirePageUser } from "@/lib/server/auth";
import { getDraft } from "@/lib/server/authoring";
import { ApiError, uuidPattern } from "@/lib/server/http";
import styles from "@/components/authoring/authoring.module.css";
export const dynamic = "force-dynamic";
export default async function DraftPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requirePageUser();
  if (user.platformRole !== "ADMIN" && !user.memberships.length)
    redirect("/candidate");
  const { id } = await params;
  if (!uuidPattern.test(id)) notFound();
  let draft;
  try {
    draft = await getDraft(user, id);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  }
  return (
    <CandidateShell user={user}>
      <div className={styles.assessmentDetailPage}>
        <nav className={styles.breadcrumbBar} aria-label="Breadcrumb">
          <Link href="/recruiter/assessments" className={styles.breadcrumbLink}>
            ← All assessments
          </Link>
          <p className={styles.resultsLink}>
            <Link href={`/recruiter/assessments/${id}/results`}>
              View candidate results →
            </Link>
          </p>
        </nav>
        <DraftEditor initial={draft} isAdmin={user.platformRole === "ADMIN"} />
      </div>
    </CandidateShell>
  );
}
