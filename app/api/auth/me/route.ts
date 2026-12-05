import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/server/auth";
import { failure } from "@/lib/server/http";
export const runtime = "nodejs";
export async function GET(request: NextRequest) {
  try { return NextResponse.json({ user: await requireApiUser(request) }, { headers: { "Cache-Control": "no-store" } }); }
  catch (error) { return failure(error); }
}
