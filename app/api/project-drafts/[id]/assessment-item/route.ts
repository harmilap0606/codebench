import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/server/auth";
import { authoringBody } from "@/lib/server/authoring-http";
import { ApiError, failure, mutationGuard, uuidPattern } from "@/lib/server/http";
import { attachProjectToAssessment } from "@/lib/server/project-assessments/drafts";

export const runtime = "nodejs";

const requestSchema = z.object({ marks: z.string().regex(/^\d{1,6}(\.\d{1,2})?$/), revision: z.number().int().positive() }).strict();

export async function PUT(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    mutationGuard(request);
    const user = await requireApiUser(request);
    const { id } = await context.params;
    if (!uuidPattern.test(id)) throw new ApiError(404, "Project draft not found.");
    const parsed = requestSchema.safeParse(await authoringBody(request));
    if (!parsed.success) throw new ApiError(400, "Provide a valid positive marks value.");
    const item = await attachProjectToAssessment(user, id, parsed.data.marks, parsed.data.revision);
    return NextResponse.json({ item }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error);
  }
}
