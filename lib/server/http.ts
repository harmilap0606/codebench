import "server-only";
import { NextRequest, NextResponse } from "next/server";
export class ApiError extends Error { constructor(public status: number, message: string) { super(message); } }
export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function session(req: NextRequest) {
  const value = req.cookies.get("rl_demo")?.value;
  if (!value || !uuidPattern.test(value)) throw new ApiError(401, "Reload the workspace to establish your local demo session.");
  return value;
}
// Exact-match allowlist. Additional origins (for example a Tailscale HTTPS
// hostname) must be configured explicitly in APP_ALLOWED_ORIGINS; never derive
// trust from the browser's Origin or Referer header.
function allowedMutationOrigins(): string[] {
  const configured = [process.env.APP_ORIGIN, process.env.APP_ALLOWED_ORIGINS]
    .filter((value): value is string => Boolean(value))
    .flatMap((value) => value.split(","))
    .map((value) => value.trim())
    .filter(Boolean);
  return configured.length ? [...new Set(configured)] : ["http://localhost:3000"];
}
export function mutationGuard(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (!origin || !allowedMutationOrigins().includes(origin)) {
    throw new ApiError(403, "Cross-origin request rejected.");
  }
}
export async function body(req: NextRequest) {
  // Bound actual body bytes, not just a caller-controlled Content-Length.
  const reader = req.body?.getReader(); if (!reader) throw new ApiError(400, "Missing request body.");
  let size = 0; const chunks: Uint8Array[] = [];
  while (true) { const { done, value } = await reader.read(); if (done) break;
    size += value.byteLength; if (size > 40000) { await reader.cancel(); throw new ApiError(413, "Request is too large."); } chunks.push(value); }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { throw new ApiError(400, "Invalid JSON."); }
}
export function failure(e: unknown) {
  if (e instanceof ApiError) return NextResponse.json({ error: e.message }, { status: e.status });
  const prismaCode = typeof e === "object" && e !== null && "code" in e && typeof e.code === "string" && /^P\d{4}$/.test(e.code) ? e.code : undefined;
  const databaseCode = typeof e === "object" && e !== null && "meta" in e && typeof e.meta === "object" && e.meta !== null && "code" in e.meta && typeof e.meta.code === "string" && /^\d{5}$/.test(e.meta.code) ? e.meta.code : undefined;
  console.error("Local demo request failed:", e instanceof Error ? e.name : "UnknownError", prismaCode ?? "", databaseCode ?? "");
  return NextResponse.json({ error: "The local service could not complete this request." }, { status: 500 });
}
