import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { languageSchema, sourceSchema } from "@/lib/contracts";
import { read, write } from "@/lib/server/storage";
import { body, failure, mutationGuard, session, ApiError } from "@/lib/server/http";
export const runtime = "nodejs";
export async function PUT(req: NextRequest) {
  try {
    mutationGuard(req); const owner = session(req);
    const parsed = z.object({ language: languageSchema, source: sourceSchema.or(z.literal("")) }).safeParse(await body(req));
    if (!parsed.success) throw new ApiError(400, "Invalid draft. Limit source to 32,000 characters.");
    const drafts = await read<Record<string, string>>("drafts-" + owner) ?? {};
    drafts[parsed.data.language] = parsed.data.source;
    await write("drafts-" + owner, drafts);
    return NextResponse.json({ savedAt: new Date().toISOString() });
  } catch(e) { return failure(e); }
}
