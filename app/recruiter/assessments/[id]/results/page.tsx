import { notFound } from "next/navigation";
import Link from "next/link";
import CandidateShell from "@/components/candidate-v2/shell";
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
    <CandidateShell user={user}>
      <nav style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "28px", fontSize: "13px", fontWeight: 600 }}>
        <Link href="/recruiter/assessments" style={{ color: "var(--text-soft)", textDecoration: "none" }}>Assessments</Link>
        <span style={{ color: "var(--text-soft)" }}>›</span>
        <Link href={`/recruiter/assessments/${id}`} style={{ color: "var(--text-soft)", textDecoration: "none" }}>Draft</Link>
        <span style={{ color: "var(--text-soft)" }}>›</span>
        <span style={{ color: "var(--text)" }}>Results</span>
        <span style={{ marginLeft: "auto", color: "var(--text-soft)" }}>·</span>
        <Link href={`/recruiter/assessments/${id}/leaderboard`} style={{ color: "var(--green)", textDecoration: "none", fontWeight: 700 }}>
          View leaderboard →
        </Link>
      </nav>
      <AuthorResults versionId={id} />
    </CandidateShell>
  );
}
