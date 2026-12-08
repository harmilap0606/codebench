import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/server/auth";
import { revokeRecruiter } from "@/lib/server/admin";
import { ApiError, failure, mutationGuard, uuidPattern } from "@/lib/server/http";
export const runtime = "nodejs";
export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    mutationGuard(request); const actor = await requireAdmin(request); const { id } = await context.params;
    if (!uuidPattern.test(id)) throw new ApiError(404, "Recruiter membership not found.");
    await revokeRecruiter(actor.id, id);
    return NextResponse.json({ revoked: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return failure(error); }
}
