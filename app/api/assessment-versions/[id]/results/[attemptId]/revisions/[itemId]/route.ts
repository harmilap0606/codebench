import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/server/auth";
import { ApiError, failure, uuidPattern } from "@/lib/server/http";
import { authorCodeRevisions } from "@/lib/server/attempt-grading";
export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string; attemptId: string; itemId: string }> }) {
  try { const user = await requireApiUser(request), { id, attemptId, itemId } = await params; if (![id, attemptId, itemId].every(value => uuidPattern.test(value))) throw new ApiError(404, "Code revisions not found."); return NextResponse.json(await authorCodeRevisions(user, id, attemptId, itemId), { headers }); }
  catch (error) { const response = failure(error); response.headers.set("Cache-Control", "no-store"); return response; }
}
