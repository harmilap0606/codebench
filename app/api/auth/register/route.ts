import { NextRequest, NextResponse } from "next/server";
import { registrationSchema } from "@/lib/auth/contracts";
import { registerAccount, attachSession } from "@/lib/server/auth";
import { ApiError, body, failure, mutationGuard } from "@/lib/server/http";
export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  try {
    mutationGuard(request);
    const parsed = registrationSchema.safeParse(await body(request));
    if (!parsed.success) throw new ApiError(400, "Provide a name, valid email and password of 12–128 characters. Extra fields are not allowed.");
    const result = await registerAccount(parsed.data);
    const response = NextResponse.json({ redirectTo: result.redirectTo }, { status: 201, headers: { "Cache-Control": "no-store" } });
    attachSession(response, result.token, result.expires);
    return response;
  } catch (error) { return failure(error); }
}
