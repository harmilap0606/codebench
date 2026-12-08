import { NextRequest, NextResponse } from "next/server";
import { passwordResetRequestSchema } from "@/lib/auth/contracts";
import { requestPasswordReset } from "@/lib/server/password-reset";
import { ApiError, body, failure, mutationGuard } from "@/lib/server/http";

export const runtime = "nodejs";
const genericMessage = "If an account exists for this email, password reset instructions will be sent.";

export async function POST(request: NextRequest) {
  try {
    mutationGuard(request);
    const parsed = passwordResetRequestSchema.safeParse(await body(request));
    if (!parsed.success) throw new ApiError(400, "Provide a valid email address.");
    await requestPasswordReset(parsed.data.email);
    return NextResponse.json({ message: genericMessage }, { status: 202, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (!(error instanceof ApiError)) {
      const code = typeof error === "object" && error !== null && "code" in error && typeof error.code === "string" && /^[A-Z0-9_]{2,20}$/.test(error.code)
        ? error.code
        : error instanceof Error ? error.name : "UNKNOWN_ERROR";
      console.error("Password reset request could not be queued:", code);
    }
    const response = failure(error);
    response.headers.set("Cache-Control", "no-store");
    return response;
  }
}
