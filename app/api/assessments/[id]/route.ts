import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/server/auth";
import { archiveAssessment } from "@/lib/server/authoring";
import { ApiError, failure, mutationGuard, uuidPattern } from "@/lib/server/http";

export const runtime = "nodejs";

export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    mutationGuard(request);
    const user = await requireApiUser(request);
    if (user.platformRole !== "ADMIN" && user.memberships.length === 0) {
      throw new ApiError(403, "Recruiter access required.");
    }
    const { id } = await context.params;
    if (!uuidPattern.test(id)) throw new ApiError(404, "Assessment not found.");
    const result = await archiveAssessment(user, id);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error);
  }
}
