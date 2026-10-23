import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/server/auth";
import { assertCanGenerateAssessments, createAssessment, listAssessments } from "@/lib/server/authoring";
import { createAssessmentSchema } from "@/lib/authoring/contracts";
import { ApiError, failure, mutationGuard } from "@/lib/server/http";
import { authoringBody } from "@/lib/server/authoring-http";
export const runtime = "nodejs";
export async function GET(request: NextRequest) {
  try { const user = await requireApiUser(request); if (user.platformRole !== "ADMIN" && !user.memberships.length) throw new ApiError(403, "Recruiter access required."); return NextResponse.json({ assessments: await listAssessments(user) }, { headers: { "Cache-Control": "no-store" } }); } catch (e) { return failure(e); }
}
export async function POST(request: NextRequest) {
  try { mutationGuard(request); const user = await requireApiUser(request); const parsed = createAssessmentSchema.safeParse(await authoringBody(request));
    if (!parsed.success) throw new ApiError(400, parsed.error.issues[0]?.message ?? "Invalid assessment.");
    assertCanGenerateAssessments(user);
    return NextResponse.json(await createAssessment(user, parsed.data), { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (e) { return failure(e); }
}
