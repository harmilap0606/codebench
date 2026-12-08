import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/server/auth";
import {
  ApiError,
  failure,
  mutationGuard,
  uuidPattern,
} from "@/lib/server/http";
import { authoringBody } from "@/lib/server/authoring-http";
import { sampleResult } from "@/lib/server/attempt-grading";
export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };
function valid(id: string) {
  if (!uuidPattern.test(id)) throw new ApiError(404, "Result not found.");
}
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; jobId: string }> },
) {
  try {
    const user = await requireApiUser(request),
      { id, jobId } = await params;
    valid(id);
    valid(jobId);
    return NextResponse.json(await sampleResult(user, id, jobId), { headers });
  } catch (e) {
    return failure(e);
  }
}
