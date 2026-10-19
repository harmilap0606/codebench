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
import { authorResults, authorRetry } from "@/lib/server/attempt-grading";
export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };
function valid(id: string) {
  if (!uuidPattern.test(id)) throw new ApiError(404, "Result not found.");
}
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireApiUser(request),
      { id } = await params;
    valid(id);
    return NextResponse.json(await authorResults(user, id), { headers });
  } catch (e) {
    return failure(e);
  }
}
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    mutationGuard(request);
    const user = await requireApiUser(request),
      { id } = await params;
    valid(id);
    const b = z
      .object({ jobId: z.string().uuid() })
      .strict()
      .safeParse(await authoringBody(request));
    if (!b.success)
      throw new ApiError(400, "Choose an unavailable result to retry.");
    return NextResponse.json(await authorRetry(user, id, b.data.jobId), {
      headers,
    });
  } catch (e) {
    return failure(e);
  }
}
