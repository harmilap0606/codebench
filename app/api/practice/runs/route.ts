import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { languageSchema, sourceSchema } from "@/lib/contracts";
import { createFreePracticeRun } from "@/lib/server/free-practice";
import { body, failure, mutationGuard, ApiError } from "@/lib/server/http";
import { practiceOwner } from "@/lib/server/practice-access";

export const runtime = "nodejs";

const runSchema = z.object({
  language: languageSchema,
  source: sourceSchema,
  stdin: z.string().max(8192),
}).strict();

export async function POST(request: NextRequest) {
  try {
    mutationGuard(request);
    const owner = await practiceOwner(request, "execute");
    const parsed = runSchema.safeParse(await body(request));
    if (!parsed.success) throw new ApiError(400, "Choose a supported language, provide code, and keep input within 8,192 characters.");
    return NextResponse.json(await createFreePracticeRun(owner, parsed.data), {
      status: 202,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return failure(error);
  }
}
