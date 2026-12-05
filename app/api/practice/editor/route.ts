import { NextRequest, NextResponse } from "next/server";
import { read } from "@/lib/server/storage";
import { failure } from "@/lib/server/http";
import { practiceOwner } from "@/lib/server/practice-access";
import { executionReady } from "@/lib/server/judge";
import type { Language } from "@/lib/contracts";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const owner = await practiceOwner(request, "workspace");
    const drafts = await read<Partial<Record<Language, string>>>(`practice-v1-drafts-${owner}`) ?? {};
    return NextResponse.json({ drafts, executionReady: executionReady() }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error);
  }
}
