import { NextRequest, NextResponse } from "next/server";
import { profileNameSchema } from "@/lib/auth/contracts";
import { requireApiUser } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { body, failure, mutationGuard, ApiError } from "@/lib/server/http";

export const runtime = "nodejs";

export async function PATCH(request: NextRequest) {
  try {
    mutationGuard(request);
    const user = await requireApiUser(request);
    const parsed = profileNameSchema.safeParse(await body(request));
    if (!parsed.success) throw new ApiError(400, "Name must contain 1–120 characters.");
    const updated = await db.user.update({ where: { id: user.id }, data: { name: parsed.data.name }, select: { name: true } });
    return NextResponse.json({ user: updated }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error);
  }
}
