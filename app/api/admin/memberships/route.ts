import { NextRequest, NextResponse } from "next/server";
import { membershipSchema } from "@/lib/auth/contracts";
import { requireAdmin } from "@/lib/server/auth";
import { grantRecruiter } from "@/lib/server/admin";
import { ApiError, body, failure, mutationGuard } from "@/lib/server/http";
export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  try {
    mutationGuard(request); const actor = await requireAdmin(request);
    const parsed = membershipSchema.safeParse(await body(request));
    if (!parsed.success) throw new ApiError(400, "Provide a valid organization and registered user's email.");
    return NextResponse.json({ membership: await grantRecruiter(actor.id, parsed.data.organizationId, parsed.data.email) }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) { return failure(error); }
}
