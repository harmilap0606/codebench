import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/server/auth";
import { authoringBody } from "@/lib/server/authoring-http";
import { ApiError, failure, mutationGuard, uuidPattern } from "@/lib/server/http";
import { createProjectDraftSchema } from "@/lib/project-assessments/contracts";
import { createProjectDraft, listProjectDrafts } from "@/lib/server/project-assessments/drafts";

export const runtime = "nodejs";

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireApiUser(request);
    const { id } = await context.params;
    if (!uuidPattern.test(id)) throw new ApiError(404, "Assessment draft not found.");
    const result = await listProjectDrafts(user, id);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    mutationGuard(request);
    const user = await requireApiUser(request);
    const { id } = await context.params;
    if (!uuidPattern.test(id)) throw new ApiError(404, "Assessment draft not found.");
    const parsed = createProjectDraftSchema.safeParse(await authoringBody(request));
    if (!parsed.success) {
      throw new ApiError(400, parsed.error.issues[0]?.message ?? "Invalid project draft.");
    }
    const draft = await createProjectDraft(user, id, parsed.data);
    return NextResponse.json({ draft }, {
      status: 201,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return failure(error);
  }
}

