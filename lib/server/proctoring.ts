import "server-only";
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { PublicUser } from "../auth/contracts";
import { db } from "./db";
import { ApiError } from "./http";
import { databaseNow } from "./attempts";
import { FACE_ANALYSIS_EVENT_TYPES, MAX_PROCTOR_EVENTS_PER_ATTEMPT, MAX_SNAPSHOTS_PER_ATTEMPT, PROCTORING_NOTICE_VERSION, type ProctorEventLike } from "../proctoring/core";

const txOptions = { timeout: 15000, maxWait: 10000 };
const faceAnalysisEventTypes = new Set<string>(FACE_ANALYSIS_EVENT_TYPES);
type Tx = Prisma.TransactionClient;
export async function proctoringAttempt(tx: Tx, user: PublicUser, id: string) {
  if (process.env.PROCTORING_ENABLED !== "true") throw new ApiError(404, "Attempt not found.");
  const a = await tx.attempt.findUnique({ where: { id }, select: { candidateId: true, state: true, startedAt: true, deadlineAt: true, assessmentVersionId: true, proctoringConsentAt: true, proctoringNoticeVersion: true, assessmentVersion: { select: { proctorMode: true } } } });
  if (!a || a.candidateId !== user.id) throw new ApiError(404, "Attempt not found.");
  const now = await databaseNow(tx);
  if (a.state !== "IN_PROGRESS" || now >= a.deadlineAt || !a.proctoringConsentAt || a.assessmentVersion.proctorMode === "OFF") throw new ApiError(409, "Proctoring is no longer active for this attempt.");
  return { ...a, now };
}

export async function recordProctorEvents(user: PublicUser, id: string, events: ProctorEventLike[], userAgent: string | null) {
  if (process.env.PROCTORING_ENABLED !== "true") throw new ApiError(404, "Attempt not found.");
  const uaHash = userAgent ? createHash("sha256").update(userAgent).digest("hex") : null;
  return db.$transaction(async tx => {
    const attempt = await proctoringAttempt(tx, user, id);
    if (events.some(event => faceAnalysisEventTypes.has(event.type)) && attempt.proctoringNoticeVersion !== PROCTORING_NOTICE_VERSION) throw new ApiError(409, "Face and head analysis was not included in the accepted proctoring notice.");
    const earliestAllowed = attempt.startedAt.getTime() - 300_000;
    const latestAllowed = attempt.now.getTime() + 300_000;
    if (events.some(event => event.occurredAt != null && (event.occurredAt < earliestAllowed || event.occurredAt > latestAllowed))) throw new ApiError(400, "Invalid proctoring event timestamp.");
    const itemIds = [...new Set(events.flatMap(event => event.itemId ? [event.itemId] : []))];
    if (itemIds.length) {
      const [questions, projects] = await Promise.all([
        tx.assessmentItem.findMany({ where: { id: { in: itemIds }, assessmentVersionId: attempt.assessmentVersionId }, select: { id: true } }),
        tx.projectAssessmentItem.findMany({ where: { id: { in: itemIds }, assessmentVersionId: attempt.assessmentVersionId }, select: { id: true } }),
      ]);
      const known = new Set([...questions, ...projects].map(item => item.id));
      if (itemIds.some(itemId => !known.has(itemId))) throw new ApiError(400, "Question does not belong to this attempt.");
    }
    const existingCount = await tx.proctorEvent.count({ where: { attemptId: id } });
    if (existingCount + events.length > MAX_PROCTOR_EVENTS_PER_ATTEMPT) throw new ApiError(429, "Proctoring event limit reached.");
    const writes = events.map(event => ({ attemptId: id, type: event.type, itemId: event.itemId ?? null, durationMs: event.durationMs ?? null, count: event.count ?? null, uaHash, createdAt: event.occurredAt == null ? undefined : new Date(event.occurredAt) }));
    const earliest = await tx.proctorEvent.findFirst({ where: { attemptId: id }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { uaHash: true } });
    if (uaHash && earliest && earliest.uaHash !== uaHash) {
      const changedCount = await tx.proctorEvent.count({ where: { attemptId: id, type: "UA_CHANGED" } });
      if (changedCount < 3) writes.push({ attemptId: id, type: "UA_CHANGED", itemId: null, durationMs: null, count: null, uaHash, createdAt: undefined });
    }
    if (existingCount + writes.length > MAX_PROCTOR_EVENTS_PER_ATTEMPT) throw new ApiError(429, "Proctoring event limit reached.");
    if (writes.length) await tx.proctorEvent.createMany({ data: writes });
    return { accepted: events.length };
  }, txOptions);
}

export async function recordProctorSnapshot(user: PublicUser, id: string, sequence: number, bytes: Buffer) {
  if (process.env.PROCTORING_ENABLED !== "true") throw new ApiError(404, "Attempt not found.");
  if (!Number.isSafeInteger(sequence) || sequence < 0 || sequence >= MAX_SNAPSHOTS_PER_ATTEMPT) throw new ApiError(400, "Invalid snapshot sequence.");
  return db.$transaction(async tx => {
    const attempt = await proctoringAttempt(tx, user, id);
    if (attempt.assessmentVersion.proctorMode !== "CAMERA" && attempt.assessmentVersion.proctorMode !== "CAMERA_SCREEN") throw new ApiError(409, "Camera snapshots are not enabled for this assessment.");
    const count = await tx.proctorSnapshot.count({ where: { attemptId: id } });
    if (count >= MAX_SNAPSHOTS_PER_ATTEMPT) throw new ApiError(429, "Snapshot limit reached.");
    try { await tx.proctorSnapshot.create({ data: { attemptId: id, sequence, data: bytes } }); }
    catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new ApiError(409, "Snapshot sequence already exists."); throw error; }
    return { accepted: true };
  }, txOptions);
}
