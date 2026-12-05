import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/server/auth";
import { markAssessmentGenerationReviewed } from "@/lib/server/ai-generation";
import { authoringBody } from "@/lib/server/authoring-http";
import { ApiError, failure, mutationGuard, uuidPattern } from "@/lib/server/http";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };
const reviewSchema = z.object({ revision: z.number().int().positive() }).strict();

export async function POST(request: NextRequest, context: Context) {
  try {
    mutationGuard(request);
    const user = await requireApiUser(request);
    const { id } = await context.params;
    if (!uuidPattern.test(id)) throw new ApiError(404, "Generation job not found.");
    const parsed = reviewSchema.safeParse(await authoringBody(request));
    if (!parsed.success) throw new ApiError(400, "A valid draft revision is required.");
    const draft = await markAssessmentGenerationReviewed(user, id, parsed.data.revision);
    return NextResponse.json({ draft }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error);
  }
}
