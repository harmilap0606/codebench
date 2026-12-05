import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/server/auth";
import { ApiError, failure, mutationGuard, uuidPattern } from "@/lib/server/http";
import { authoringBody } from "@/lib/server/authoring-http";
import { startRequest, answerRequest, submitRequest } from "@/lib/attempts/core";
import { assignmentAttempt, startAttempt, attemptDetails, saveAttemptAnswer, submitAttempt } from "@/lib/server/attempts";
export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };
function valid(id: string) { if (!uuidPattern.test(id))
    throw new ApiError(404, "Attempt or assignment not found."); }
export async function PUT(request: NextRequest, { params }: {
    params: Promise<{
        id: string;
        itemId: string;
    }>;
}) { try {
    mutationGuard(request);
    const user = await requireApiUser(request), { id, itemId } = await params;
    valid(id);
    valid(itemId);
    const parsed = answerRequest.safeParse(await authoringBody(request));
    if (!parsed.success)
        throw new ApiError(400, "Invalid answer. Code must be at most 32 KiB; only enabled languages and valid options are accepted.");
    const result = await saveAttemptAnswer(user, id, itemId, parsed.data);
    return NextResponse.json(result, { status: result.closed ? 409 : 200, headers });
}
catch (e) {
    return failure(e);
} }
