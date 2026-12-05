import "server-only";
import { createHash } from "node:crypto";
import type { PublicUser } from "@/lib/auth/contracts";
import { activeProjectRuntimeProfile } from "@/lib/project-assessments/runtime-profiles";
import { db } from "@/lib/server/db";
import { ApiError } from "@/lib/server/http";
import { databaseNow, expireAttempt, owned } from "@/lib/server/attempts";

export type CandidateTerminalOwner = {
  userId: string;
  attemptId: string;
  projectItemId: string;
};

function requireOwner(owner: CandidateTerminalOwner) {
  for (const id of [owner.userId, owner.attemptId, owner.projectItemId]) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      throw new ApiError(400, "Invalid terminal session identity.");
    }
  }
}

export async function createCandidateTerminal(
  user: PublicUser,
  attemptId: string,
  projectItemId: string,
  revision: number,
) {
  const project = await db.$transaction(async (tx) => {
    const { a } = await owned(tx, user, attemptId);
    const now = await databaseNow(tx);
    const current = await expireAttempt(tx, a, now);
    if (current.state !== "IN_PROGRESS" || now >= current.deadlineAt) {
      throw new ApiError(409, "The assessment attempt is closed. The terminal cannot start.");
    }
    const item = await tx.projectAssessmentItem.findFirst({
      where: { id: projectItemId, assessmentVersionId: current.assessmentVersionId },
      select: {
        projectDraft: {
          select: {
            runtimeProfileId: true,
            files: {
              where: { role: { in: ["CANDIDATE", "VISIBLE_TEST"] } },
              orderBy: { path: "asc" },
              select: { path: true, role: true, content: true },
            },
          },
        },
      },
    });
    if (!item) throw new ApiError(404, "Project question not found.");
    const answer = await tx.projectAttemptAnswer.findUnique({
      where: { attemptId_projectItemId: { attemptId, projectItemId } },
      select: { revision: true, submission: { select: { files: { orderBy: { path: "asc" }, select: { path: true, content: true } } } } },
    });
    const answerRevision = answer?.revision ?? 0;
    if (revision !== answerRevision) {
      throw new ApiError(409, "Saved project files changed. Save or reload the current revision before starting the terminal.");
    }
    const savedFiles = answer?.submission.files ?? [];
    const saved = new Map<string, string>(savedFiles.map((file) => [file.path, file.content] as const));
    const files = item.projectDraft.files.map((file) => ({
      path: file.path,
      content: file.role === "CANDIDATE" ? (saved.get(file.path) ?? file.content) : file.content,
    }));
    if (!files.length) throw new ApiError(409, "This project has no candidate-visible files to run.");
    const expectedCandidatePaths = item.projectDraft.files.filter((file) => file.role === "CANDIDATE").map((file) => file.path).sort();
    if (saved.size && (saved.size !== expectedCandidatePaths.length || expectedCandidatePaths.some((path) => !saved.has(path)))) {
      throw new ApiError(409, "Saved project files do not match the published project revision.");
    }
    return { runtimeProfileId: item.projectDraft.runtimeProfileId, remainingMs: current.deadlineAt.getTime() - now.getTime(), files };
  }, { timeout: 15_000, maxWait: 10_000 });

  const runtime = activeProjectRuntimeProfile(project.runtimeProfileId);
  if (runtime.status !== "ENABLED" || !runtime.imageDigest) {
    throw new ApiError(503, "The isolated live terminal is not deployed for this project runtime yet.");
  }
  const owner = { userId: user.id, attemptId, projectItemId };
  requireOwner(owner);
  return {
    owner,
    runtimeProfileId: runtime.id,
    imageDigest: runtime.imageDigest,
    remainingMs: project.remainingMs,
    files: project.files.map((file) => ({
      ...file,
      sha256: createHash("sha256").update(file.content, "utf8").digest("hex"),
    })),
  };
}

export async function assertCandidateTerminalOwner(
  user: PublicUser,
  attemptId: string,
  projectItemId: string,
  requireActive = false,
) {
  const owner = { userId: user.id, attemptId, projectItemId };
  requireOwner(owner);
  await db.$transaction(async (tx) => {
    const { a } = await owned(tx, user, attemptId);
    if (requireActive) {
      const now = await databaseNow(tx);
      const current = await expireAttempt(tx, a, now);
      if (current.state !== "IN_PROGRESS" || now >= current.deadlineAt) {
        throw new ApiError(409, "The assessment attempt is closed.");
      }
    }
    const item = await tx.projectAssessmentItem.findFirst({
      where: { id: projectItemId, assessmentVersionId: a.assessmentVersionId },
      select: { id: true },
    });
    if (!item) throw new ApiError(404, "Project question not found.");
  }, { timeout: 15_000, maxWait: 10_000 });
  return owner;
}
