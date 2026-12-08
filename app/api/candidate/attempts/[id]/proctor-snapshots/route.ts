import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/server/auth";
import { ApiError, failure, mutationGuard, uuidPattern } from "@/lib/server/http";
import { MAX_SNAPSHOT_BYTES } from "@/lib/proctoring/core";
import { recordProctorSnapshot } from "@/lib/server/proctoring";
export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };
async function imageBytes(request: NextRequest) {
  const reader = request.body?.getReader(); if (!reader) throw new ApiError(400, "Missing image body.");
  const chunks: Uint8Array[] = []; let size = 0;
  while (true) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > MAX_SNAPSHOT_BYTES) { await reader.cancel(); throw new ApiError(413, "Snapshot is too large."); } chunks.push(value); }
  if (size < 100) throw new ApiError(400, "Invalid snapshot image.");
  const data = Buffer.concat(chunks);
  if (data[0] !== 0xff || data[1] !== 0xd8 || data[2] !== 0xff) throw new ApiError(400, "Invalid snapshot image.");
  return data;
}
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    mutationGuard(request);
    const user = await requireApiUser(request), { id } = await params;
    if (!uuidPattern.test(id)) throw new ApiError(404, "Attempt not found.");
    if (process.env.PROCTORING_ENABLED !== "true") throw new ApiError(404, "Attempt not found.");
    if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "image/jpeg") throw new ApiError(400, "JPEG snapshot required.");
    const sequence = Number(new URL(request.url).searchParams.get("sequence"));
    if (!Number.isSafeInteger(sequence) || sequence < 0 || sequence > 1_000_000) throw new ApiError(400, "Invalid snapshot sequence.");
    return NextResponse.json(await recordProctorSnapshot(user, id, sequence, await imageBytes(request)), { headers });
  } catch (error) { const response = failure(error); response.headers.set("Cache-Control", "no-store"); return response; }
}
