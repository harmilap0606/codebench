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
import { requestSample } from "@/lib/server/attempt-grading";
export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };
function valid(id: string) {
  if (!uuidPattern.test(id)) throw new ApiError(404, "Result not found.");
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
      .object({ itemId: z.string().uuid(), revision: z.number().int().min(1) })
      .strict()
      .safeParse(await authoringBody(request));
    if (!b.success)
      throw new ApiError(400, "Use a saved question and answer revision.");
    return NextResponse.json(
      await requestSample(user, id, b.data.itemId, b.data.revision),
      { status: 202, headers },
    );
  } catch (e) {
    return failure(e);
  }
}
