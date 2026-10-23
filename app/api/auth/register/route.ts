import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { registrationSchema } from "@/lib/auth/contracts";
import { registerAccount, attachSession } from "@/lib/server/auth";
import { ApiError, body, failure, mutationGuard } from "@/lib/server/http";
export const runtime = "nodejs";
function signupMigrationMissing(error: unknown) {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  const metadata = error.meta ?? {};
  const table = String(metadata.table ?? "");
  const detail = String(metadata.message ?? "");
  const missingTables = ["EmailVerification", "EmailVerificationOutbox", "RecruiterAccessRequest"];
  return (error.code === "P2021" && missingTables.some(name => table.includes(name))) ||
    (error.code === "P2010" && String(metadata.code ?? "") === "42P01" && missingTables.some(name => detail.includes(name)));
}
export async function POST(request: NextRequest) {
  try {
    mutationGuard(request);
    const parsed = registrationSchema.safeParse(await body(request));
    if (!parsed.success) throw new ApiError(400, "Provide a name, valid email and password of 12–128 characters. Extra fields are not allowed.");
    const result = await registerAccount(parsed.data);
    const response = NextResponse.json({ redirectTo: result.redirectTo, recruiterRequest: result.recruiterRequest }, { status: 201, headers: { "Cache-Control": "no-store" } });
    attachSession(response, result.token, result.expires);
    return response;
  } catch (error) {
    if (signupMigrationMissing(error)) {
      console.error("Signup failed because required database migrations are missing.");
      return NextResponse.json({
        error: "Signup database migrations are missing. Ask the designated Aiven maintainer to apply 20261019000100_standalone_email_verification and 20261023000100_recruiter_access_requests, then retry.",
      }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
    return failure(error);
  }
}
