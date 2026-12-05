import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/server/auth";
import { authorProjectSubmission } from "@/lib/server/attempt-grading";
import { ApiError, failure, uuidPattern } from "@/lib/server/http";

export const runtime = "nodejs";

export async function GET(
  request: NextRequest,
  context: {
    params: Promise<{
      id: string;
      attemptId: string;
      projectItemId: string;
    }>;
  },
) {
  try {
    const user = await requireApiUser(request);
    const { id, attemptId, projectItemId } = await context.params;
    if (![id, attemptId, projectItemId].every((value) => uuidPattern.test(value)))
      throw new ApiError(404, "Project submission not found.");
    const submission = await authorProjectSubmission(
      user,
      id,
      attemptId,
      projectItemId,
    );
    return NextResponse.json(submission, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return failure(error);
  }
}
