import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/server/auth";
import { ApiError, failure, uuidPattern } from "@/lib/server/http";
import { getProjectDraft } from "@/lib/server/project-assessments/drafts";

export const runtime = "nodejs";

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireApiUser(request);
    const { id } = await context.params;
    if (!uuidPattern.test(id)) throw new ApiError(404, "Project draft not found.");
    const draft = await getProjectDraft(user, id);
    const manifest = {
      schemaVersion: "codebench.project-assessment.v1",
      slug: draft.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || draft.id,
      title: draft.title,
      description: draft.description,
      difficulty: draft.difficulty,
      durationMinutes: draft.durationMinutes,
      runtimeProfileId: draft.runtimeProfileId,
      commands: draft.commands,
      previewEnabled: draft.previewEnabled,
      previewPort: draft.previewPort,
      revision: draft.revision,
      contentHash: draft.contentHash,
      files: draft.files.map(({ path, role, content, editable }) => ({ path, role, encoding: "utf-8", editable, content })),
    };
    const filename = `${manifest.slug || "project-assessment"}.manifest.json`;
    return new NextResponse(JSON.stringify(manifest, null, 2), {
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    return failure(error);
  }
}
