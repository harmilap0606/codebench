import { notFound, redirect } from "next/navigation";
import Portal from "@/components/auth/portal";
import DraftEditor from "@/components/authoring/draft-editor";
import styles from "@/components/authoring/authoring.module.css";
import { requirePageUser } from "@/lib/server/auth";
import { getDraft } from "@/lib/server/authoring";
import { ApiError, uuidPattern } from "@/lib/server/http";
export const dynamic = "force-dynamic";
export default async function DraftPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePageUser(); if (user.platformRole !== "ADMIN" && !user.memberships.length) redirect("/candidate");
  const { id } = await params; if (!uuidPattern.test(id)) notFound();
  let draft;
  try { draft = await getDraft(user,id); } catch (e) { if (e instanceof ApiError && e.status === 404) notFound(); throw e; }
  return <Portal user={user} title="Assessment authoring">
    <div className={styles.assessmentDetailPage}>
      <p className={styles.resultsLink}><a href={`/recruiter/assessments/${id}/results`}>View candidate results</a></p>
      <DraftEditor initial={draft} isAdmin={user.platformRole === "ADMIN"}/>
    </div>
  </Portal>;
}
