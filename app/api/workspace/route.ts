import { NextRequest, NextResponse } from "next/server";
import { problem } from "@/lib/server/problem";
import { history } from "@/lib/server/evaluations";
import { executionReady } from "@/lib/server/judge";
import { read } from "@/lib/server/storage";
import { failure } from "@/lib/server/http";
import { practiceOwner } from "@/lib/server/practice-access";
export const runtime = "nodejs";
export async function GET(req: NextRequest) {
  try {
    const owner = await practiceOwner(req, "workspace");
    return NextResponse.json({ problem, history: await history(owner),
      drafts: await read("practice-v1-drafts-" + owner) ?? {}, executionReady: executionReady() },
      { headers: { "Cache-Control": "no-store" } });
  } catch (e) { return failure(e); }
}
