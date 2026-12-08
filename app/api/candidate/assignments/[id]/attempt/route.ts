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
    return NextResponse.json(await assignmentAttempt(user, id), { headers });
}
catch (e) {
    return failure(e);
} }
export async function POST(request: NextRequest, { params }: {
    params: Promise<{
        id: string;
    }>;
}) { try {
    mutationGuard(request);
    const user = await requireApiUser(request), { id } = await params;
    valid(id);
    const parsed = startRequest.safeParse(await authoringBody(request));
    if (!parsed.success)
        throw new ApiError(400, "Invalid start request.");
    return NextResponse.json(await startAttempt(user, id, parsed.data), { headers });
}
catch (e) {
    return failure(e);
} }
