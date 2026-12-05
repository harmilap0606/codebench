import { NextRequest } from "next/server";
import { requireApiUser } from "@/lib/server/auth";
import { assertCandidateTerminalOwner } from "@/lib/server/project-assessments/candidate-terminal";
import { ApiError, failure, uuidPattern } from "@/lib/server/http";
import { openProjectTerminalEvents } from "@/lib/server/project-runner/client";

export const runtime = "nodejs";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string; projectItemId: string; sessionId: string }> },
) {
  try {
    const user = await requireApiUser(request);
    const { id: attemptId, projectItemId, sessionId } = await context.params;
    if (![attemptId, projectItemId, sessionId].every((value) => uuidPattern.test(value))) {
      throw new ApiError(404, "Terminal session not found.");
    }
    const owner = await assertCandidateTerminalOwner(user, attemptId, projectItemId);
    const upstream = await openProjectTerminalEvents(sessionId, owner, request.signal);
    return new Response(upstream.body, {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return failure(error);
  }
}
