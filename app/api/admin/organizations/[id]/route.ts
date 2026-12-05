import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/server/auth";
import { updateOrganization } from "@/lib/server/admin";
import { ApiError, body, failure, mutationGuard, uuidPattern } from "@/lib/server/http";

export const runtime = "nodejs";

const patchOrganizationSchema = z
  .object({
    name: z.string().trim().min(1).max(160).optional(),
    status: z.enum(["ACTIVE", "DISABLED"]).optional(),
  })
  .refine(data => data.name !== undefined || data.status !== undefined, {
    message: "Provide a name or status to update.",
  });

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    mutationGuard(request);
    const actor = await requireAdmin(request);
    const { id } = await context.params;
    if (!uuidPattern.test(id)) throw new ApiError(404, "Organization not found.");

    const parsed = patchOrganizationSchema.safeParse(await body(request));
    if (!parsed.success) {
      throw new ApiError(400, "Provide a valid organization name (1–160 characters) or status.");
    }

    const organization = await updateOrganization(actor.id, id, parsed.data);
    return NextResponse.json(
      { organization },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return failure(error);
  }
}
