import { NextRequest, NextResponse } from "next/server";
import { loginSchema } from "@/lib/auth/contracts";
import { loginAccount, attachSession } from "@/lib/server/auth";
import { ApiError, body, failure, mutationGuard } from "@/lib/server/http";
export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  try {
    mutationGuard(request);
    const parsed = loginSchema.safeParse(await body(request));
    if (!parsed.success) throw new ApiError(400, "Provide a valid email and password.");
    const result = await loginAccount(parsed.data);
    const response = NextResponse.json({ redirectTo: result.redirectTo }, { headers: { "Cache-Control": "no-store" } });
    attachSession(response, result.token, result.expires);
    return response;
  } catch (error) { return failure(error); }
}
