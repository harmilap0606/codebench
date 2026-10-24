import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { languageSchema, sourceSchema } from "@/lib/contracts";
import { read, write } from "@/lib/server/storage";
import { body, failure, mutationGuard, ApiError } from "@/lib/server/http";
import { practiceOwner, practiceExclusive } from "@/lib/server/practice-access";
export const runtime = "nodejs";
export async function PUT(req: NextRequest) {
  try {
    mutationGuard(req); const owner = await practiceOwner(req, "draft");
    const parsed = z.object({ language: languageSchema, source: sourceSchema.or(z.literal("")) }).safeParse(await body(req));
    if (!parsed.success) throw new ApiError(400, "Invalid draft. Limit source to 32,000 characters.");
    if (Buffer.byteLength(parsed.data.source, "utf8") > 32000) throw new ApiError(413, "Practice source exceeds 32,000 bytes.");
    await practiceExclusive("draft:" + owner, async () => {
      const drafts = await read<Record<string, string>>("practice-v1-drafts-" + owner) ?? {};
      drafts[parsed.data.language] = parsed.data.source;
      await write("practice-v1-drafts-" + owner, drafts);
    });
    return NextResponse.json({ savedAt: new Date().toISOString() });
  } catch(e) { return failure(e); }
}
