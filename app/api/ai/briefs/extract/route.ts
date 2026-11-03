import { NextRequest, NextResponse } from "next/server";
import { briefExtractRequestSchema, followUpQuestions, missingBriefFields, sanitizeBriefText } from "@/lib/ai/contracts";
import { BRIEF_PROMPT_VERSION } from "@/lib/ai/prompts/brief-v1";
import { getAiProvider } from "@/lib/ai/provider";
import { requireApiUser } from "@/lib/server/auth";
import { assertCanGenerateAssessments, loadAuthoringVersion } from "@/lib/server/authoring";
import { db } from "@/lib/server/db";
import { ApiError, failure, mutationGuard, uuidPattern } from "@/lib/server/http";
import { authoringBody } from "@/lib/server/authoring-http";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    mutationGuard(request);
    const user = await requireApiUser(request);
    assertCanGenerateAssessments(user);
    const parsed = briefExtractRequestSchema.safeParse(await authoringBody(request));
    if (!parsed.success) {
      throw new ApiError(400, parsed.error.issues[0]?.message ?? "Invalid brief extraction request.");
    }

    let organizationId: string | null = null;
    if (parsed.data.assessmentVersionId) {
      if (!uuidPattern.test(parsed.data.assessmentVersionId)) {
        throw new ApiError(404, "Draft not found.");
      }
      const version = await db.$transaction(async (tx) => (
        loadAuthoringVersion(tx, user, parsed.data.assessmentVersionId!)
      ));
      if (version.state !== "DRAFT") {
        throw new ApiError(409, "AI brief extraction is available only for an existing draft.");
      }
      organizationId = version.assessment.organizationId;
    }

    const provider = getAiProvider();
    const brief = await provider.extractBrief(sanitizeBriefText(parsed.data.text));
    const missingFields = missingBriefFields(brief);
    await db.auditLog.create({
      data: {
        actorId: user.id,
        organizationId,
        action: "ai.brief.extract",
        entityType: "AiBrief",
        details: {
          provider: provider.name,
          model: provider.model,
          promptVersion: BRIEF_PROMPT_VERSION,
          missingFieldCount: missingFields.length,
          mock: provider.name === "mock",
        },
      },
    });

    return NextResponse.json({
      brief,
      missingFields,
      followUpQuestions: followUpQuestions(brief),
      provider: provider.name,
      model: provider.model,
      promptVersion: BRIEF_PROMPT_VERSION,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error);
  }
}
