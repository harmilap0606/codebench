import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/server/auth";
import { authoringBody } from "@/lib/server/authoring-http";
import { ApiError, failure, mutationGuard, uuidPattern } from "@/lib/server/http";
import { validateProjectDraft } from "@/lib/server/project-assessments/drafts";

export const runtime = "nodejs";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    mutationGuard(request);
    const user = await requireApiUser(request);
    const { id } = await context.params;
    if (!uuidPattern.test(id)) throw new ApiError(404, "Project draft not found.");
    const body = await authoringBody(request);
    if (!Number.isSafeInteger(body?.revision) || body.revision < 1 || typeof body?.contentHash !== "string") {
      throw new ApiError(400, "Provide a saved revision and content hash.");
    }
    const result = await validateProjectDraft(user, id, body.revision, body.contentHash);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error);
  }
}
