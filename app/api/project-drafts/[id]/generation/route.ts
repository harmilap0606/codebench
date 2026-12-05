import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/server/auth";
import { authoringBody } from "@/lib/server/authoring-http";
import { ApiError, failure, mutationGuard, uuidPattern } from "@/lib/server/http";
import { enqueueProjectGeneration } from "@/lib/server/project-generation";

export const runtime = "nodejs";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    mutationGuard(request);
    const user = await requireApiUser(request);
    const { id } = await context.params;
    if (!uuidPattern.test(id)) throw new ApiError(404, "Project draft not found.");
    const job = await enqueueProjectGeneration(user, id, await authoringBody(request, 20000));
    return NextResponse.json({ job }, { status: 202, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error);
  }
}
