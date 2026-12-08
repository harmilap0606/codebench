import { NextRequest, NextResponse } from "next/server";
import { passwordResetConfirmSchema } from "@/lib/auth/contracts";
import { completePasswordReset } from "@/lib/server/password-reset";
import { ApiError, body, failure, mutationGuard } from "@/lib/server/http";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    mutationGuard(request);
    const parsed = passwordResetConfirmSchema.safeParse(await body(request));
    if (!parsed.success) throw new ApiError(400, "Provide a valid reset link and a password of 12–128 characters.");
    const result = await completePasswordReset(parsed.data.token, parsed.data.newPassword);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const response = failure(error);
    response.headers.set("Cache-Control", "no-store");
    return response;
  }
}
