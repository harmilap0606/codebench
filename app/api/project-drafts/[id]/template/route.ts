import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/server/auth";
import { authoringBody } from "@/lib/server/authoring-http";
import { ApiError, failure, mutationGuard, uuidPattern } from "@/lib/server/http";
import { replaceProjectDraftFiles } from "@/lib/server/project-assessments/drafts";
import { projectTemplates } from "@/lib/server/project-assessments/templates/catalog";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    await requireApiUser(request);
    return NextResponse.json({ templates: projectTemplates.map(({ id, label, summary }) => ({ id, label, summary })) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    mutationGuard(request);
    const user = await requireApiUser(request);
    const { id } = await context.params;
    if (!uuidPattern.test(id)) throw new ApiError(404, "Project draft not found.");
    const body = await authoringBody(request);
    const template = projectTemplates.find(value => value.id === body?.templateId);
    if (!template || !Number.isSafeInteger(body?.revision) || body.revision < 1) {
      throw new ApiError(400, "Select a supported starter template and current revision.");
    }
    const draft = await replaceProjectDraftFiles(user, id, {
      revision: body.revision,
      files: template.files.map(file => ({ ...file })),
    }, { title: template.title, description: template.description, difficulty: template.difficulty, durationMinutes: template.durationMinutes,
      runtimeProfileId: template.runtimeProfileId, commands: template.commands });
    return NextResponse.json({ draft, template: { id: template.id, label: template.label } }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error);
  }
}
