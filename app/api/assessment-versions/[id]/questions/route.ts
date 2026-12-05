import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/server/auth";
import { saveQuestion } from "@/lib/server/authoring";
import { questionRequestSchema } from "@/lib/authoring/contracts";
import { authoringBody } from "@/lib/server/authoring-http";
import { ApiError, failure, mutationGuard, uuidPattern } from "@/lib/server/http";
export const runtime = "nodejs";
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try { mutationGuard(request); const user = await requireApiUser(request), { id } = await context.params; if (!uuidPattern.test(id)) throw new ApiError(404, "Draft not found.");
    const parsed = questionRequestSchema.safeParse(await authoringBody(request)); if (!parsed.success) throw new ApiError(400, parsed.error.issues[0]?.message ?? "Invalid question.");
    return NextResponse.json({ draft: await saveQuestion(user, id, parsed.data.revision, parsed.data.question) }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (e) { return failure(e); }
}
