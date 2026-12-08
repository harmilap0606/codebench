import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/server/auth";
import { failure, mutationGuard } from "@/lib/server/http";
import { resendEmailVerification } from "@/lib/server/email-verification";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    mutationGuard(request);
    const user = await requireApiUser(request);
    const result = await resendEmailVerification(user.id);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error);
  }
}
