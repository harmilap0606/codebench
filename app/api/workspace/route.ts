import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { problem } from "@/lib/server/problem";
import { history } from "@/lib/server/evaluations";
import { executionReady } from "@/lib/server/judge";
import { read } from "@/lib/server/storage";
import { failure, uuidPattern } from "@/lib/server/http";
export const runtime = "nodejs";
export async function GET(req: NextRequest) {
  try {
    const existing = req.cookies.get("rl_demo")?.value;
    const owner = existing && uuidPattern.test(existing) ? existing : randomUUID();
    const response = NextResponse.json({ problem, history: await history(owner), drafts: await read("drafts-" + owner) ?? {}, executionReady: executionReady() });
    response.headers.set("Cache-Control", "no-store");
    if (owner !== existing) response.cookies.set("rl_demo", owner, { httpOnly: true, sameSite: "strict", secure: req.nextUrl.protocol === "https:", path: "/", maxAge: 86400 * 7 });
    return response;
  } catch(e) { return failure(e); }
}
