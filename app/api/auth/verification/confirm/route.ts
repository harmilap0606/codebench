import { NextRequest, NextResponse } from "next/server";
import { tokenRequest } from "@/lib/invitations/core";
import { confirmEmailVerification } from "@/lib/server/email-verification";
import { ApiError, body, failure, mutationGuard } from "@/lib/server/http";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    mutationGuard(request);
    const parsed = tokenRequest.safeParse(await body(request));
    if (!parsed.success) throw new ApiError(400, "Invalid verification link.");
    const result = await confirmEmailVerification(parsed.data.token);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error);
  }
}
