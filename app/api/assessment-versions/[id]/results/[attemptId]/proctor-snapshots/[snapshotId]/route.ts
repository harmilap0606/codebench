import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/server/auth";
import { ApiError, failure, uuidPattern } from "@/lib/server/http";
import { authorProctorSnapshotImage } from "@/lib/server/attempt-grading";
export const runtime = "nodejs";
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string; attemptId: string; snapshotId: string }> }) {
  try {
    const user = await requireApiUser(request), { id, attemptId, snapshotId } = await params;
    if (![id, attemptId, snapshotId].every(value => uuidPattern.test(value))) throw new ApiError(404, "Proctoring snapshot not found.");
    const data = await authorProctorSnapshotImage(user, id, attemptId, snapshotId);
    return new NextResponse(new Uint8Array(data), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
  } catch (error) { const response = failure(error); response.headers.set("Cache-Control", "no-store"); return response; }
}
