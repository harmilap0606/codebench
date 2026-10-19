import { NextRequest, NextResponse } from "next/server";
import { organizationSchema } from "@/lib/auth/contracts";
import { requireAdmin } from "@/lib/server/auth";
import { createOrganization } from "@/lib/server/admin";
import { ApiError, body, failure, mutationGuard } from "@/lib/server/http";
export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  try {
    mutationGuard(request); const actor = await requireAdmin(request);
    const parsed = organizationSchema.safeParse(await body(request));
    if (!parsed.success) throw new ApiError(400, "Provide an organization name of 1–160 characters.");
    return NextResponse.json({ organization: await createOrganization(actor.id, parsed.data.name) }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) { return failure(error); }
}
