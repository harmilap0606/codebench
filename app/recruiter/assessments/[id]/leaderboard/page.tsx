import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import Portal from "@/components/auth/portal";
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
    <Portal user={user} title="Assessment leaderboard">
      <p>
        <Link href={`/recruiter/assessments/${id}/results`}>Back to candidate results</Link>
      </p>
      <LeaderboardView initial={leaderboard} />
    </Portal>
  );
}
