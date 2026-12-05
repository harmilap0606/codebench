import { NextRequest, NextResponse } from "next/server";
import { clearSession, logoutAccount, tokenFromRequest } from "@/lib/server/auth";
import { failure, mutationGuard } from "@/lib/server/http";
export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  try {
    mutationGuard(request);
    await logoutAccount(tokenFromRequest(request));
    const response = NextResponse.json({ redirectTo: "/login" }, { headers: { "Cache-Control": "no-store" } });
    clearSession(response); return response;
  } catch (error) { return failure(error); }
}
