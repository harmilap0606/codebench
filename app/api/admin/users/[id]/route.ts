import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/server/auth";
import { setUserStatus } from "@/lib/server/admin";
import { ApiError, body, failure, mutationGuard, uuidPattern } from "@/lib/server/http";

export const runtime = "nodejs";

const patchUserSchema = z.object({
  status: z.enum(["ACTIVE", "DISABLED"]),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    mutationGuard(request);
    const actor = await requireAdmin(request);
    const { id } = await context.params;
    if (!uuidPattern.test(id)) throw new ApiError(404, "User not found.");

    const parsed = patchUserSchema.safeParse(await body(request));
    if (!parsed.success) throw new ApiError(400, "Provide a valid account status.");

    const user = await setUserStatus(actor.id, id, parsed.data.status);
    return NextResponse.json({ user }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error);
  }
}
