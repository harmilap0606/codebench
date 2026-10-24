import { NextRequest, NextResponse } from "next/server";
import { get } from "@/lib/server/evaluations";
import { failure } from "@/lib/server/http";
import { practiceOwner } from "@/lib/server/practice-access";
export const runtime = "nodejs";
export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try { const { id } = await context.params; return NextResponse.json(await get(await practiceOwner(req, "poll"), id), { headers: { "Cache-Control": "no-store" } }); }
  catch(e) { return failure(e); }
}
