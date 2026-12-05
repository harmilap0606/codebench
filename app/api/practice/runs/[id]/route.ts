import { NextRequest, NextResponse } from "next/server";
import { getFreePracticeRun } from "@/lib/server/free-practice";
import { failure } from "@/lib/server/http";
import { practiceOwner } from "@/lib/server/practice-access";

export const runtime = "nodejs";

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const owner = await practiceOwner(request, "poll");
    const { id } = await context.params;
    return NextResponse.json(await getFreePracticeRun(owner, id), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return failure(error);
  }
}
