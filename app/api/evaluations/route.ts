import { NextRequest, NextResponse } from "next/server";
import { evaluationSchema } from "@/lib/contracts";
import { create } from "@/lib/server/evaluations";
import { body, failure, mutationGuard, ApiError } from "@/lib/server/http";
import { practiceOwner } from "@/lib/server/practice-access";
export const runtime = "nodejs";
export async function POST(req: NextRequest) {
  try { mutationGuard(req); const owner = await practiceOwner(req, "execute"); const parsed = evaluationSchema.safeParse(await body(req));
    if (!parsed.success) throw new ApiError(400, "Choose a supported language and provide 1–32,000 source characters.");
    const { language, source, mode } = parsed.data;
    return NextResponse.json(await create(owner, language, source, mode), { status: 202 });
  } catch(e) { return failure(e); }
}
