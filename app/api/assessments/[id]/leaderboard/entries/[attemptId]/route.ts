import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/server/auth";
import { overrideLeaderboardScore } from "@/lib/server/leaderboard";
import { ApiError, body, failure, mutationGuard, uuidPattern } from "@/lib/server/http";

export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };
const overrideSchema = z
  .object({
    score: z.number().min(0).max(100).refine(
      (score) =>
        Math.abs(score * 100 - Math.round(score * 100)) < 0.00000001,
      "Score can have at most two decimal places.",
    ),
    reason: z.string().trim().min(5).max(1000),
  })
  .strict();

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; attemptId: string }> },
) {
  try {
    mutationGuard(request);
    const user = await requireApiUser(request);
    const { id, attemptId } = await params;
    if (!uuidPattern.test(id) || !uuidPattern.test(attemptId))
      throw new ApiError(404, "Leaderboard entry not found.");
    const parsed = overrideSchema.safeParse(await body(request));
    if (!parsed.success)
      throw new ApiError(400, "Provide a score from 0 to 100 and a reason of 5 to 1000 characters.");
    return NextResponse.json(
      await overrideLeaderboardScore(
        user,
        id,
        attemptId,
        parsed.data.score,
        parsed.data.reason,
      ),
      { headers },
    );
  } catch (error) {
    return failure(error);
  }
}
