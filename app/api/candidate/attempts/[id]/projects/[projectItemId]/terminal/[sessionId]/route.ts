import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/server/auth";
import { assertCandidateTerminalOwner } from "@/lib/server/project-assessments/candidate-terminal";
import { ApiError, failure, mutationGuard, uuidPattern } from "@/lib/server/http";
import { stopProjectTerminal } from "@/lib/server/project-runner/client";

export const runtime = "nodejs";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string; projectItemId: string; sessionId: string }> },
) {
  try {
    mutationGuard(request);
    const user = await requireApiUser(request);
    const { id: attemptId, projectItemId, sessionId } = await context.params;
    if (![attemptId, projectItemId, sessionId].every((value) => uuidPattern.test(value))) {
      throw new ApiError(404, "Terminal session not found.");
    }
    const owner = await assertCandidateTerminalOwner(user, attemptId, projectItemId);
    await stopProjectTerminal(sessionId, owner);
    return NextResponse.json({ stopped: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error);
  }
}
