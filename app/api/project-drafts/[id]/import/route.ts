import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/server/auth";
import { ApiError, failure, mutationGuard, uuidPattern } from "@/lib/server/http";
import { importProjectZip, projectZipLimits } from "@/lib/server/project-assessments/import-zip";
import { replaceProjectDraftFiles } from "@/lib/server/project-assessments/drafts";

export const runtime = "nodejs";
const MAX_MULTIPART_BYTES = projectZipLimits.archiveBytes + 1024 * 1024;

async function boundedBody(request: NextRequest) {
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError(400, "Upload a ZIP archive.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_MULTIPART_BYTES) {
      await reader.cancel();
      throw new ApiError(413, "ZIP upload exceeds the 13 MiB request limit.");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    mutationGuard(request);
    const user = await requireApiUser(request);
    const { id } = await context.params;
    if (!uuidPattern.test(id)) throw new ApiError(404, "Project draft not found.");
    const contentType = request.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().startsWith("multipart/form-data;")) throw new ApiError(400, "Use a multipart ZIP upload.");
    let form: FormData;
    try {
      form = await new Response(await boundedBody(request), { headers: { "Content-Type": contentType } }).formData();
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(400, "ZIP upload form is malformed.");
    }
    const revision = Number(form.get("revision"));
    const archive = form.get("archive");
    if (!Number.isSafeInteger(revision) || revision < 1 || !(archive instanceof File)) {
      throw new ApiError(400, "Provide the current draft revision and a ZIP archive.");
    }
    if (!archive.name.toLowerCase().endsWith(".zip") || archive.size > projectZipLimits.archiveBytes) {
      throw new ApiError(400, "Choose a ZIP archive of 12 MiB or less.");
    }
    const files = importProjectZip(Buffer.from(await archive.arrayBuffer()));
    const draft = await replaceProjectDraftFiles(user, id, { revision, files });
    return NextResponse.json({ draft, importedCount: files.length }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error);
  }
}
