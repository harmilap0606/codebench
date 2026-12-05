import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/server/auth";
import { saveQuestion, deleteQuestion } from "@/lib/server/authoring";
import { questionRequestSchema, deleteQuestionSchema } from "@/lib/authoring/contracts";
import { authoringBody } from "@/lib/server/authoring-http";
import { ApiError, failure, mutationGuard, uuidPattern } from "@/lib/server/http";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string; itemId: string }> };
export async function PUT(request: NextRequest, context: Context) {
  try { mutationGuard(request); const user = await requireApiUser(request), { id, itemId } = await context.params;
    if (!uuidPattern.test(id) || !uuidPattern.test(itemId)) throw new ApiError(404, "Question not found.");
    const parsed = questionRequestSchema.safeParse(await authoringBody(request)); if (!parsed.success) throw new ApiError(400, parsed.error.issues[0]?.message ?? "Invalid question.");
    return NextResponse.json({ draft: await saveQuestion(user, id, parsed.data.revision, parsed.data.question, itemId) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) { return failure(e); }
}
export async function DELETE(request: NextRequest, context: Context) {
  try { mutationGuard(request); const user = await requireApiUser(request), { id, itemId } = await context.params;
    if (!uuidPattern.test(id) || !uuidPattern.test(itemId)) throw new ApiError(404, "Question not found.");
    const parsed = deleteQuestionSchema.safeParse(await authoringBody(request)); if (!parsed.success) throw new ApiError(400, "Provide the current draft revision.");
    return NextResponse.json({ draft: await deleteQuestion(user, id, parsed.data.revision, itemId) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) { return failure(e); }
}
