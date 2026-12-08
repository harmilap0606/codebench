import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { decryptPayload, decryptVerificationPayload, publicOrigin, tokenHash, mailFailure, retryDelay } from "../lib/invitations/core";
import { gmailTransport, invitationMessage, verificationMessage } from "../lib/server/mailer";
import { checkConnectionUrl } from "./db-safety.mjs";
const db = new PrismaClient(), owner = randomUUID();
let stopping = false, lastMaintenance = 0;
let preferVerification = true;
for (const s of ["SIGTERM", "SIGINT"] as const)
    process.on(s, () => { stopping = true; });
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
function heartbeat() { writeFileSync("/tmp/recruitlab-mail-heartbeat", String(Date.now())); }
async function claim() { const rows = await db.$queryRaw<{
    id: string;
}[]> `UPDATE "EmailOutbox" SET state='SENDING',attempts=attempts+1,"leaseOwner"=${owner},"leaseUntil"=now()+interval '120 seconds',"updatedAt"=now() WHERE id=(SELECT id FROM "EmailOutbox" WHERE attempts<5 AND ((state IN ('QUEUED','RETRY') AND "nextAttemptAt"<=now()) OR (state='SENDING' AND "leaseUntil"<now())) ORDER BY "nextAttemptAt" LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING id`; return rows[0]?.id; }
async function claimVerification() { const rows = await db.$queryRaw<{
    id: string;
}[]> `UPDATE "EmailVerificationOutbox" SET state='SENDING',attempts=attempts+1,"leaseOwner"=${owner},"leaseUntil"=now()+interval '120 seconds',"updatedAt"=now() WHERE id=(SELECT o.id FROM "EmailVerificationOutbox" o JOIN "EmailVerification" v ON v.id=o."verificationId" WHERE o.attempts<5 AND v."consumedAt" IS NULL AND v."expiresAt">now() AND ((o.state IN ('QUEUED','RETRY') AND o."nextAttemptAt"<=now()) OR (o.state='SENDING' AND o."leaseUntil"<now())) ORDER BY o."nextAttemptAt" LIMIT 1 FOR UPDATE OF o SKIP LOCKED) RETURNING id`; return rows[0]?.id; }
async function deliver(id: string, origin: string, sender: ReturnType<typeof gmailTransport>) {
    const job = await db.emailOutbox.findUnique({ where: { id }, include: { invitation: { include: { invitedBy: { select: { id: true, status: true, platformRole: true } }, assessmentVersion: { include: { assessment: { include: { organization: true } } } } } } } });
    if (!job || job.state !== "SENDING" || job.leaseOwner !== owner)
        return;
    async function record(state: "SENT" | "RETRY" | "FAILED" | "CANCELLED", code: string | null, messageId?: string) {
        await db.$transaction(async (tx) => { const updated = await tx.emailOutbox.updateMany({ where: { id, state: "SENDING", leaseOwner: owner, leaseUntil: { gt: new Date() } }, data: { state, lastErrorCode: code, messageId: messageId?.slice(0, 200) ?? null, sentAt: state === "SENT" ? new Date() : null, nextAttemptAt: new Date(Date.now() + retryDelay(job!.attempts)), leaseOwner: null, leaseUntil: null } }); if (updated.count)
            await tx.auditLog.create({ data: { actorId: job!.invitation.invitedById, organizationId: job!.invitation.assessmentVersion.assessment.organizationId, action: `INVITATION_EMAIL_${state}`, entityType: "EmailOutbox", entityId: id, details: { attempt: job!.attempts, ...(code ? { code } : {}) } } }); });
    }
    const inv = job.invitation, v = inv.assessmentVersion, actor = inv.invitedBy;
    const membership = await db.membership.findUnique({ where: { organizationId_userId: { organizationId: v.assessment.organizationId, userId: actor.id } } });
    if (inv.generation !== job.generation || inv.state !== "PENDING" || inv.expiresAt <= new Date() || v.state !== "PUBLISHED" || v.assessment.archivedAt || v.assessment.organization.status !== "ACTIVE" || actor.status !== "ACTIVE" || !(actor.platformRole === "ADMIN" || (actor.id === v.assessment.ownerId && membership && !membership.revokedAt))) {
        await record("CANCELLED", "INVITATION_NO_LONGER_ELIGIBLE");
        return;
    }
    let payload;
    try {
        payload = decryptPayload(job.encryptedPayload);
        const link = new URL(payload.link), token = new URLSearchParams(link.hash.slice(1)).get("token");
        if (payload.to !== inv.email || link.origin !== origin || link.pathname !== "/invitations/accept" || link.search || !token || tokenHash(token) !== inv.tokenHash)
            throw Error();
    }
    catch {
        await record("FAILED", "EMAIL_PAYLOAD_CONFIGURATION_ERROR");
        return;
    }
    try {
        const info = await sender.transport.sendMail(invitationMessage(payload, sender.user, id));
        if (!info.accepted?.length) {
            await record("FAILED", "SMTP_RECIPIENT_NOT_ACCEPTED");
            return;
        }
        await record("SENT", null, info.messageId);
    }
    catch (error) {
        const failure = mailFailure(error);
        await record(failure.retry && job.attempts < 5 ? "RETRY" : "FAILED", failure.code);
    }
}
async function deliverVerification(id: string, origin: string, sender: ReturnType<typeof gmailTransport>) {
    const job = await db.emailVerificationOutbox.findUnique({
        where: { id },
        include: { verification: { include: { user: { select: { id: true, name: true, email: true, status: true, emailVerifiedAt: true } } } } },
    });
    if (!job || job.state !== "SENDING" || job.leaseOwner !== owner)
        return;
    async function record(state: "SENT" | "RETRY" | "FAILED" | "CANCELLED", code: string | null, messageId?: string) {
        await db.$transaction(async (tx) => { const updated = await tx.emailVerificationOutbox.updateMany({ where: { id, state: "SENDING", leaseOwner: owner, leaseUntil: { gt: new Date() } }, data: { state, lastErrorCode: code, messageId: messageId?.slice(0, 200) ?? null, sentAt: state === "SENT" ? new Date() : null, encryptedPayload: ["SENT", "FAILED", "CANCELLED"].includes(state) ? "" : job!.encryptedPayload, nextAttemptAt: new Date(Date.now() + retryDelay(job!.attempts)), leaseOwner: null, leaseUntil: null } }); if (updated.count)
            await tx.auditLog.create({ data: { actorId: job!.verification.user.id, action: `EMAIL_VERIFICATION_EMAIL_${state}`, entityType: "EmailVerificationOutbox", entityId: id, details: { attempt: job!.attempts, ...(code ? { code } : {}) } } }); });
    }
    const verification = job.verification, user = verification.user;
    if (verification.consumedAt || verification.expiresAt <= new Date() || user.status !== "ACTIVE" || user.emailVerifiedAt) {
        await record("CANCELLED", "VERIFICATION_NO_LONGER_ELIGIBLE");
        return;
    }
    let payload;
    try {
        payload = decryptVerificationPayload(job.encryptedPayload);
        const link = new URL(payload.link), token = new URLSearchParams(link.hash.slice(1)).get("token");
        if (payload.to !== user.email || link.origin !== origin || link.pathname !== "/verify-email" || link.search || !token || tokenHash(token) !== verification.tokenHash)
            throw Error();
    }
    catch {
        await record("FAILED", "EMAIL_PAYLOAD_CONFIGURATION_ERROR");
        return;
    }
    try {
        const info = await sender.transport.sendMail(verificationMessage(payload, sender.user, id));
        if (!info.accepted?.length) {
            await record("FAILED", "SMTP_RECIPIENT_NOT_ACCEPTED");
            return;
        }
        await record("SENT", null, info.messageId);
    }
    catch (error) {
        const failure = mailFailure(error);
        await record(failure.retry && job.attempts < 5 ? "RETRY" : "FAILED", failure.code);
    }
}
async function main() {
    checkConnectionUrl(process.env.DATABASE_URL, "recruitlab_app", "recruitlab");
    const origin = publicOrigin(), sender = gmailTransport();
    console.log("Mail worker started; Gmail STARTTLS enabled. No credentials or invitation links will be logged.");
    try {
        while (!stopping) {
            try {
                if (Date.now() - lastMaintenance > 60000) {
                    lastMaintenance = Date.now();
                    // Stop expired/accepted/revoked jobs that have not started sending.
                    await db.emailOutbox.updateMany({ where: { state: { in: ["QUEUED", "RETRY"] }, invitation: { OR: [{ state: { in: ["ACCEPTED", "REVOKED"] } }, { expiresAt: { lte: new Date() } }] } }, data: { state: "CANCELLED", lastErrorCode: "INVITATION_NO_LONGER_ELIGIBLE" } });
                    // Retain receipts/state, but remove no-longer-needed encrypted bearer links.
                    await db.emailOutbox.updateMany({ where: { state: { in: ["SENT", "FAILED", "CANCELLED"] }, encryptedPayload: { not: "" }, invitation: { OR: [{ state: { in: ["ACCEPTED", "REVOKED"] } }, { expiresAt: { lte: new Date() } }] } }, data: { encryptedPayload: "" } });
                    await db.emailVerificationOutbox.updateMany({ where: { state: { in: ["QUEUED", "RETRY"] }, verification: { OR: [{ consumedAt: { not: null } }, { expiresAt: { lte: new Date() } }, { user: { status: { not: "ACTIVE" } } }] } }, data: { state: "CANCELLED", encryptedPayload: "", lastErrorCode: "VERIFICATION_NO_LONGER_ELIGIBLE" } });
                    await db.emailVerificationOutbox.updateMany({ where: { state: { in: ["SENT", "FAILED", "CANCELLED"] }, encryptedPayload: { not: "" } }, data: { encryptedPayload: "" } });
                }
                // Exhausted sends whose process died after SMTP acceptance remain ambiguous, not falsely delivered.
                await db.emailOutbox.updateMany({ where: { state: "SENDING", attempts: { gte: 5 }, leaseUntil: { lt: new Date() } }, data: { state: "FAILED", lastErrorCode: "DELIVERY_UNCONFIRMED_AFTER_INTERRUPTION", leaseOwner: null, leaseUntil: null } });
                await db.emailVerificationOutbox.updateMany({ where: { state: "SENDING", attempts: { gte: 5 }, leaseUntil: { lt: new Date() } }, data: { state: "FAILED", lastErrorCode: "DELIVERY_UNCONFIRMED_AFTER_INTERRUPTION", encryptedPayload: "", leaseOwner: null, leaseUntil: null } });
                let kind: "verification" | "invitation" | undefined;
                let id: string | undefined;
                const claims = preferVerification ? [claimVerification, claim] : [claim, claimVerification];
                for (const claimQueue of claims) {
                    id = await claimQueue();
                    if (id) {
                        kind = claimQueue === claimVerification ? "verification" : "invitation";
                        break;
                    }
                }
                preferVerification = !preferVerification;
                heartbeat();
                if (id) {
                    if (kind === "verification") await deliverVerification(id, origin, sender);
                    else await deliver(id, origin, sender);
                    heartbeat();
                    await sleep(1000);
                }
                else
                    await sleep(2000);
            }
            catch {
                console.error("Mail queue temporarily unavailable; private data omitted.");
                await sleep(5000);
            }
        }
    }
    finally {
        sender.transport.close();
    }
}
main().catch(() => { console.error("Mail worker configuration invalid. Check private email/database configuration."); process.exitCode = 1; }).finally(async () => db.$disconnect());
