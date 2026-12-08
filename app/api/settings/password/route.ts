import { NextRequest, NextResponse } from "next/server";
import { changePasswordSchema } from "@/lib/auth/contracts";
import { attachSession, changePasswordAccount, requireApiUser } from "@/lib/server/auth";
import { body, failure, mutationGuard, ApiError } from "@/lib/server/http";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    mutationGuard(request);
    const user = await requireApiUser(request);
    const parsed = changePasswordSchema.safeParse(await body(request));
    if (!parsed.success) throw new ApiError(400, parsed.error.issues[0]?.message ?? "Provide your current password and a new password of 12–128 characters.");
    const session = await changePasswordAccount(user.id, parsed.data.currentPassword, parsed.data.newPassword);
    const response = NextResponse.json({ message: "Password changed. Other signed-in sessions have been signed out." }, {
      headers: { "Cache-Control": "no-store" },
    });
    attachSession(response, session.token, session.expires);
    return response;
  } catch (error) {
    return failure(error);
  }
}
