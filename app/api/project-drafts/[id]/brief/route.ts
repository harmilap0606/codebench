import { NextRequest, NextResponse } from "next/server";
import {
  PROJECT_BRIEF_PROMPT_VERSION,
  missingProjectBriefFields,
  projectBriefExtractRequestSchema,
  projectBriefFollowUpQuestions,
} from "@/lib/ai/project-brief";
import { sanitizeBriefText } from "@/lib/ai/contracts";
import { getOllamaProjectBriefExtractor } from "@/lib/ai/provider";
import { requireApiUser } from "@/lib/server/auth";
import { assertCanGenerateAssessments } from "@/lib/server/authoring";
import { authoringBody } from "@/lib/server/authoring-http";
import { db } from "@/lib/server/db";
import { ApiError, failure, mutationGuard, uuidPattern } from "@/lib/server/http";
import { getProjectDraftBriefContext } from "@/lib/server/project-assessments/drafts";

export const runtime = "nodejs";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    mutationGuard(request);
    const user = await requireApiUser(request);
    assertCanGenerateAssessments(user);
    const { id } = await context.params;
    if (!uuidPattern.test(id)) throw new ApiError(404, "Project draft not found.");

    const parsed = projectBriefExtractRequestSchema.safeParse(await authoringBody(request));
    if (!parsed.success) {
      throw new ApiError(400, parsed.error.issues[0]?.message ?? "Invalid project brief extraction request.");
    }

    const project = await getProjectDraftBriefContext(user, id);
    if (project.revision !== parsed.data.revision) {
      throw new ApiError(409, "Project draft changed. Reload before extracting a brief.");
    }

    const extractor = getOllamaProjectBriefExtractor();
    const brief = await extractor.extract(sanitizeBriefText(parsed.data.text));
    const missingFields = missingProjectBriefFields(brief);
    await db.auditLog.create({
      data: {
        actorId: user.id,
        organizationId: project.organizationId,
        action: "ai.project_brief.extract",
        entityType: "ProjectDraft",
        entityId: id,
        details: {
          provider: extractor.provider,
          model: extractor.model,
          promptVersion: PROJECT_BRIEF_PROMPT_VERSION,
          missingFieldCount: missingFields.length,
        },
      },
    });

    return NextResponse.json({
      brief,
      missingFields,
      followUpQuestions: projectBriefFollowUpQuestions(brief),
      provider: extractor.provider,
      model: extractor.model,
      promptVersion: PROJECT_BRIEF_PROMPT_VERSION,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error);
  }
}
