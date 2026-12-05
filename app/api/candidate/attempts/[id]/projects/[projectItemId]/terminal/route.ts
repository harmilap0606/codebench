import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createCandidateTerminal } from "@/lib/server/project-assessments/candidate-terminal";
import { requireApiUser } from "@/lib/server/auth";
import { authoringBody } from "@/lib/server/authoring-http";
import { ApiError, failure, mutationGuard, uuidPattern } from "@/lib/server/http";
import { startProjectTerminal, stopProjectTerminal } from "@/lib/server/project-runner/client";

export const runtime = "nodejs";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string; projectItemId: string }> },
) {
  try {
    mutationGuard(request);
    const user = await requireApiUser(request);
    const { id: attemptId, projectItemId } = await context.params;
    if (!uuidPattern.test(attemptId) || !uuidPattern.test(projectItemId)) {
      throw new ApiError(404, "Project question not found.");
    }
    const body = await authoringBody(request, 4096);
    if (!body || !Number.isSafeInteger(body.revision) || body.revision < 0) {
      throw new ApiError(400, "Provide the current saved project revision.");
    }
    const project = await createCandidateTerminal(user, attemptId, projectItemId, body.revision);
    const sessionId = randomUUID();
    try {
      await startProjectTerminal({ sessionId, ...project });
    } catch (error) {
      await stopProjectTerminal(sessionId, project.owner).catch(() => {});
      throw error;
    }
    return NextResponse.json({ sessionId }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error);
  }
}
