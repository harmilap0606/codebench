import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/server/auth";
import { reviewRecruiterAccessRequest } from "@/lib/server/admin";
import { ApiError, body, failure, mutationGuard, uuidPattern } from "@/lib/server/http";

export const runtime = "nodejs";

const reviewSchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED"]),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    mutationGuard(request);
    const actor = await requireAdmin(request);
    const { id } = await context.params;
    if (!uuidPattern.test(id)) throw new ApiError(404, "Recruiter access request not found.");

    const parsed = reviewSchema.safeParse(await body(request));
    if (!parsed.success) throw new ApiError(400, "Provide a valid review decision.");

    const result = await reviewRecruiterAccessRequest(actor.id, id, parsed.data.decision);
    return NextResponse.json({ request: result }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error);
  }
}
