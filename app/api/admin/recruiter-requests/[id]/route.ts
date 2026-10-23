import { NextRequest, NextResponse } from "next/server";
import { recruiterAccessReviewSchema } from "@/lib/auth/contracts";
import { requireAdmin } from "@/lib/server/auth";
import { reviewRecruiterAccessRequest } from "@/lib/server/admin";
import { ApiError, body, failure, mutationGuard, uuidPattern } from "@/lib/server/http";

export const runtime = "nodejs";
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    mutationGuard(request);
    const actor = await requireAdmin(request);
    const { id } = await context.params;
    if (!uuidPattern.test(id)) throw new ApiError(404, "Pending recruiter request not found.");
    const parsed = recruiterAccessReviewSchema.safeParse(await body(request));
    if (!parsed.success) throw new ApiError(400, parsed.error.issues[0]?.message ?? "Invalid review.");
    const result = await reviewRecruiterAccessRequest(actor.id, id, parsed.data.decision, parsed.data.organizationId);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error);
  }
}
