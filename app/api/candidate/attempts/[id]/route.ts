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
export async function GET(request: NextRequest, { params }: {
    params: Promise<{
        id: string;
    }>;
}) { try {
    const user = await requireApiUser(request), { id } = await params;
    valid(id);
    return NextResponse.json(await attemptDetails(user, id), { headers });
}
catch (e) {
    return failure(e);
} }
