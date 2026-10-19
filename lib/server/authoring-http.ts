import "server-only";
import type { NextRequest } from "next/server";
import { ApiError } from "./http";
export async function authoringBody(request: NextRequest) {
  const reader = request.body?.getReader(); if (!reader) throw new ApiError(400, "Missing request body.");
  const chunks: Uint8Array[] = []; let bytes = 0;
  while (true) { const { done, value } = await reader.read(); if (done) break; bytes += value.byteLength;
    if (bytes > 512 * 1024) { await reader.cancel(); throw new ApiError(413, "Question payload exceeds 512 KiB."); } chunks.push(value); }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { throw new ApiError(400, "Invalid JSON."); }
}
