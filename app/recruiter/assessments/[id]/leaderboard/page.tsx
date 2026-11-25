import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import CandidateShell from "@/components/candidate-v2/shell";
import LeaderboardView from "@/components/grading/leaderboard";
import { requirePageUser } from "@/lib/server/auth";
import { getLeaderboard } from "@/lib/server/leaderboard";
import { ApiError, uuidPattern } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export default async function LeaderboardPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requirePageUser();
  if (user.platformRole === "ADMIN" || !user.memberships.length)
    redirect("/candidate");
  const { id } = await params;
  if (!uuidPattern.test(id)) notFound();

  let leaderboard;
  try {
    leaderboard = await getLeaderboard(user, id);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }

  return (
    <CandidateShell user={user}>
      <nav style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "28px", fontSize: "13px", fontWeight: 600 }}>
        <Link href="/recruiter/assessments" style={{ color: "var(--text-soft)", textDecoration: "none" }}>Assessments</Link>
        <span style={{ color: "var(--text-soft)" }}>›</span>
        <Link href={`/recruiter/assessments/${id}`} style={{ color: "var(--text-soft)", textDecoration: "none" }}>Draft</Link>
        <span style={{ color: "var(--text-soft)" }}>›</span>
        <Link href={`/recruiter/assessments/${id}/results`} style={{ color: "var(--text-soft)", textDecoration: "none" }}>Results</Link>
        <span style={{ color: "var(--text-soft)" }}>›</span>
        <span style={{ color: "var(--text)" }}>Leaderboard</span>
      </nav>
      <LeaderboardView initial={leaderboard} />
    </CandidateShell>
  );
}
