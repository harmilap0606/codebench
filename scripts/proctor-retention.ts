import { PrismaClient } from "@prisma/client";
import { checkConnectionUrl } from "./db-safety.mjs";

async function main() {
  const attemptArg = process.argv.indexOf("--attempt-id");
  const requestedAttemptId = attemptArg >= 0 ? process.argv[attemptArg + 1] : null;
  if (attemptArg >= 0 && (!requestedAttemptId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestedAttemptId))) {
    throw new Error("Use --attempt-id followed by the exact UUID when processing an evidence deletion request.");
  }
  const configured = process.env.PROCTOR_RETENTION_DAYS ?? "90";
  if (!/^\d+$/.test(configured)) throw new Error("PROCTOR_RETENTION_DAYS must be an integer from 1 to 3650.");
  const days = Number(configured);
  if (!Number.isInteger(days) || days < 1 || days > 3650) throw new Error("PROCTOR_RETENTION_DAYS must be an integer from 1 to 3650.");
  checkConnectionUrl(process.env.DATABASE_URL, "recruitlab_app", "recruitlab");
  const db = new PrismaClient();
  let snapshotsDeleted = 0, eventsDeleted = 0;
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  try {
    if (requestedAttemptId) {
      const attempt = await db.attempt.findUnique({ where: { id: requestedAttemptId }, select: { id: true, assessmentVersion: { select: { assessment: { select: { organizationId: true } } } } } });
      if (!attempt) throw new Error("Attempt not found; no evidence was deleted.");
      const [snapshots, events] = await Promise.all([
        db.proctorSnapshot.count({ where: { attemptId: requestedAttemptId } }),
        db.proctorEvent.count({ where: { attemptId: requestedAttemptId } }),
      ]);
      await db.$transaction(async tx => {
        await tx.auditLog.create({ data: { organizationId: attempt.assessmentVersion.assessment.organizationId, action: "PROCTOR_EVIDENCE_ERASED", entityType: "ProctorEvidence", entityId: requestedAttemptId, details: { reason: "DATA_SUBJECT_REQUEST", snapshots, events } } });
        await tx.proctorSnapshot.deleteMany({ where: { attemptId: requestedAttemptId } });
        await tx.proctorEvent.deleteMany({ where: { attemptId: requestedAttemptId } });
      });
      console.log(`request=processed snapshots=${snapshots} events=${events}`);
      return;
    }
    while (true) {
      const rows = await db.proctorSnapshot.findMany({ where: { attempt: { finalizedAt: { lt: cutoff } } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: 500, select: { id: true } });
      if (!rows.length) break;
      const deleted = await db.proctorSnapshot.deleteMany({ where: { id: { in: rows.map(row => row.id) } } });
      snapshotsDeleted += deleted.count;
    }
    while (true) {
      const rows = await db.proctorEvent.findMany({ where: { attempt: { finalizedAt: { lt: cutoff } } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: 500, select: { id: true } });
      if (!rows.length) break;
      const deleted = await db.proctorEvent.deleteMany({ where: { id: { in: rows.map(row => row.id) } } });
      eventsDeleted += deleted.count;
    }
    console.log(`snapshots=${snapshotsDeleted} events=${eventsDeleted}`);
  } finally { await db.$disconnect(); }
}

main().catch(() => { console.error("Proctor retention cleanup failed; verify configuration and database access."); process.exitCode = 1; });
