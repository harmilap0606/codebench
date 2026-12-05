import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/server/auth";
import { authoringBody } from "@/lib/server/authoring-http";
import { assertCandidateTerminalOwner } from "@/lib/server/project-assessments/candidate-terminal";
import { ApiError, failure, mutationGuard, uuidPattern } from "@/lib/server/http";
import { writeProjectTerminalInput } from "@/lib/server/project-runner/client";

export const runtime = "nodejs";

export async function POST(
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
    const body = await authoringBody(request, 8192);
    if (!body || typeof body.text !== "string" || body.text.length < 1 || Buffer.byteLength(body.text, "utf8") > 4096) {
      throw new ApiError(400, "Terminal input must be between 1 and 4,096 bytes.");
    }
    const owner = await assertCandidateTerminalOwner(user, attemptId, projectItemId, true);
    await writeProjectTerminalInput(sessionId, owner, body.text);
    return NextResponse.json({ accepted: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error);
  }
}
