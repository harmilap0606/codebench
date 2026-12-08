import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/server/auth";
import { ApiError, failure, mutationGuard, uuidPattern } from "@/lib/server/http";
import { authoringBody } from "@/lib/server/authoring-http";
import { proctorBatchRequest } from "@/lib/proctoring/core";
import { recordProctorEvents } from "@/lib/server/proctoring";
export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    mutationGuard(request);
    const user = await requireApiUser(request), { id } = await params;
    if (!uuidPattern.test(id)) throw new ApiError(404, "Attempt not found.");
    if (process.env.PROCTORING_ENABLED !== "true") throw new ApiError(404, "Attempt not found.");
    const parsed = proctorBatchRequest.safeParse(await authoringBody(request, 8 * 1024));
    if (!parsed.success) throw new ApiError(400, "Invalid proctoring events.");
    return NextResponse.json(await recordProctorEvents(user, id, parsed.data.events, request.headers.get("user-agent")), { headers });
  } catch (error) { const response = failure(error); response.headers.set("Cache-Control", "no-store"); return response; }
}
