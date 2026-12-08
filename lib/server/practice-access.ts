import "server-only";
import { NextRequest } from "next/server";
import { ApiError } from "./http";
import type { PracticeAction } from "../practice-policy";

// Account authentication only: no added per-minute, daily or shared practice quotas.
export async function practiceOwner(req: NextRequest, _action: PracticeAction) {
  const { requireApiUser } = await import("./auth");
  const user = await requireApiUser(req);
  return user.id;
}

// Single web process only. Protect overlapping writes, not usage quotas.
const state = globalThis as unknown as { practiceBusy?: Set<string> };
export async function practiceExclusive<T>(key: string, work: () => Promise<T>): Promise<T> {
  const busy = state.practiceBusy ??= new Set<string>();
  if (busy.has(key)) throw new ApiError(409, "Practice request already in progress. Please retry shortly.");
  busy.add(key);
  try { return await work(); } finally { busy.delete(key); }
}
