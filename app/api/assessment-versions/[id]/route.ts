import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/server/auth";
import { getDraft, saveSettings } from "@/lib/server/authoring";
import { settingsRequestSchema } from "@/lib/authoring/contracts";
import { authoringBody } from "@/lib/server/authoring-http";
import { ApiError, failure, mutationGuard, uuidPattern } from "@/lib/server/http";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };
export async function GET(request: NextRequest, context: Context) {
  try { const user = await requireApiUser(request), { id } = await context.params; if (!uuidPattern.test(id)) throw new ApiError(404, "Draft not found."); return NextResponse.json({ draft: await getDraft(user, id) }, { headers: { "Cache-Control": "no-store" } }); } catch (e) { return failure(e); }
}
export async function PATCH(request: NextRequest, context: Context) {
  try { mutationGuard(request); const user = await requireApiUser(request), { id } = await context.params; if (!uuidPattern.test(id)) throw new ApiError(404, "Draft not found.");
    const parsed = settingsRequestSchema.safeParse(await authoringBody(request)); if (!parsed.success) throw new ApiError(400, parsed.error.issues[0]?.message ?? "Invalid settings.");
    return NextResponse.json({ draft: await saveSettings(user, id, parsed.data.revision, parsed.data.settings) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) { return failure(e); }
}
