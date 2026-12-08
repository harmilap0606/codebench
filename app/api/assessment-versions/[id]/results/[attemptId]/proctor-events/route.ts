import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/server/auth";
import { ApiError, failure, uuidPattern } from "@/lib/server/http";
import { authorProctorEvents } from "@/lib/server/attempt-grading";
export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string; attemptId: string }> }) {
  try { const user = await requireApiUser(request), { id, attemptId } = await params; if (!uuidPattern.test(id) || !uuidPattern.test(attemptId)) throw new ApiError(404, "Proctoring events not found."); return NextResponse.json(await authorProctorEvents(user, id, attemptId), { headers }); }
  catch (error) { const response = failure(error); response.headers.set("Cache-Control", "no-store"); return response; }
}
