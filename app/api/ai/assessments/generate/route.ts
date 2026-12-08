import { NextRequest, NextResponse } from "next/server";
import { assessmentGenerationRequestSchema } from "@/lib/ai/assessment-generation";
import { requireApiUser } from "@/lib/server/auth";
import { enqueueAssessmentGeneration } from "@/lib/server/ai-generation";
import { authoringBody } from "@/lib/server/authoring-http";
import { ApiError, failure, mutationGuard } from "@/lib/server/http";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    mutationGuard(request);
    const user = await requireApiUser(request);
    const parsed = assessmentGenerationRequestSchema.safeParse(await authoringBody(request));
    if (!parsed.success) {
      throw new ApiError(400, parsed.error.issues[0]?.message ?? "Invalid assessment generation request.");
    }
    const job = await enqueueAssessmentGeneration(user, parsed.data);
    return NextResponse.json(job, { status: 202, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error);
  }
}
