import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/server/auth";
import { getLeaderboard, updateLeaderboardRubric } from "@/lib/server/leaderboard";
import { ApiError, body, failure, mutationGuard, uuidPattern } from "@/lib/server/http";

export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };
const rubricSchema = z
  .object({
    correctnessWeight: z.number().int().min(0).max(100),
    runtimeWeight: z.number().int().min(0).max(100),
  })
  .strict()
  .refine(
    (weights) =>
      weights.correctnessWeight + weights.runtimeWeight === 100,
    "Weights must total 100.",
  );

function validVersionId(id: string) {
  if (!uuidPattern.test(id)) throw new ApiError(404, "Leaderboard not found.");
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireApiUser(request);
    const { id } = await params;
    validVersionId(id);
    return NextResponse.json(await getLeaderboard(user, id), { headers });
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    mutationGuard(request);
    const user = await requireApiUser(request);
    const { id } = await params;
    validVersionId(id);
    const parsed = rubricSchema.safeParse(await body(request));
    if (!parsed.success)
      throw new ApiError(400, "Scoring weights must be whole-number percentages totaling 100.");
    return NextResponse.json(
      await updateLeaderboardRubric(user, id, parsed.data),
      { headers },
    );
  } catch (error) {
    return failure(error);
  }
}
