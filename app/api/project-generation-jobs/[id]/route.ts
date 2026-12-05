import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/server/auth";
import { authoringBody } from "@/lib/server/authoring-http";
import { ApiError, failure, mutationGuard, uuidPattern } from "@/lib/server/http";
import { getProjectGenerationStatus, reviewProjectGeneration } from "@/lib/server/project-generation";

export const runtime = "nodejs";
type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const user = await requireApiUser(request);
    const { id } = await context.params;
    if (!uuidPattern.test(id)) throw new ApiError(404, "Project generation job not found.");
    return NextResponse.json(await getProjectGenerationStatus(user, id), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    mutationGuard(request);
    const user = await requireApiUser(request);
    const { id } = await context.params;
    if (!uuidPattern.test(id)) throw new ApiError(404, "Project generation job not found.");
    const result = await reviewProjectGeneration(user, id, await authoringBody(request));
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error);
  }
}
