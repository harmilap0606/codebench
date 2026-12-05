import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/server/auth";
import { ApiError, failure, uuidPattern } from "@/lib/server/http";
import { getProjectPreview } from "@/lib/server/project-assessments/drafts";

export const runtime = "nodejs";

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireApiUser(request);
    const { id } = await context.params;
    if (!uuidPattern.test(id)) throw new ApiError(404, "Project draft not found.");
    const revision = Number(request.nextUrl.searchParams.get("revision"));
    const contentHash = request.nextUrl.searchParams.get("contentHash") ?? "";
    if (!Number.isSafeInteger(revision) || revision < 1 || !/^[a-f0-9]{64}$/i.test(contentHash)) {
      throw new ApiError(400, "Provide a saved revision and content hash.");
    }
    const preview = await getProjectPreview(user, id, revision, contentHash);
    return NextResponse.json(preview, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error);
  }
}
