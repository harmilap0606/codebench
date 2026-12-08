import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/server/auth";
import { ApiError, failure, uuidPattern } from "@/lib/server/http";
import { authorCodeRevision } from "@/lib/server/attempt-grading";
export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string; attemptId: string; itemId: string; revision: string }> }) {
  try {
    const user = await requireApiUser(request), { id, attemptId, itemId, revision: value } = await params;
    if (![id, attemptId, itemId].every(value => uuidPattern.test(value)) || !/^\d{1,7}$/.test(value)) throw new ApiError(404, "Code revision not found.");
    const revision = Number(value); if (!Number.isSafeInteger(revision) || revision > 2_000_000) throw new ApiError(404, "Code revision not found.");
    return NextResponse.json(await authorCodeRevision(user, id, attemptId, itemId, revision), { headers });
  } catch (error) { const response = failure(error); response.headers.set("Cache-Control", "no-store"); return response; }
}
