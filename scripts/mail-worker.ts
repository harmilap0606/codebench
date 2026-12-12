import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { decryptPasswordResetPayload, decryptVerificationPayload, publicOrigin, tokenHash, mailFailure, retryDelay, smtpFailureDiagnostics, validateInvitationPayload } from "../lib/invitations/core";
import { gmailTransport, invitationMessage, passwordResetMessage, verificationMessage } from "../lib/server/mailer";
import { checkConnectionUrl } from "./db-safety.mjs";
const db = new PrismaClient(), owner = randomUUID();
let stopping = false, lastMaintenance = 0;
let queueRotation = 0;
let passwordResetStorageAvailable = false;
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
async function claimPasswordReset() { const rows = await db.$queryRaw<{
    id: string;
}[]> `UPDATE "PasswordResetOutbox" SET state='SENDING',attempts=attempts+1,"leaseOwner"=${owner},"leaseUntil"=now()+interval '120 seconds',"updatedAt"=now() WHERE id=(SELECT o.id FROM "PasswordResetOutbox" o JOIN "PasswordReset" r ON r.id=o."passwordResetId" WHERE o.attempts<5 AND r."consumedAt" IS NULL AND r."expiresAt">now() AND ((o.state IN ('QUEUED','RETRY') AND o."nextAttemptAt"<=now()) OR (o.state='SENDING' AND o."leaseUntil"<now())) ORDER BY o."nextAttemptAt" LIMIT 1 FOR UPDATE OF o SKIP LOCKED) RETURNING id`; return rows[0]?.id; }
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
    const validation = validateInvitationPayload(job.encryptedPayload, inv.email, origin, inv.tokenHash);
    if (!validation.valid) {
        console.error("Invitation payload validation failed.", { reason: validation.reason });
        await record("FAILED", "EMAIL_PAYLOAD_CONFIGURATION_ERROR");
        return;
    }
    const payload = validation.payload;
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
        console.error("Invitation SMTP delivery failed.", { code: failure.code, ...smtpFailureDiagnostics(error) });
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
        console.error("Verification SMTP delivery failed.", { code: failure.code, ...smtpFailureDiagnostics(error) });
        await record(failure.retry && job.attempts < 5 ? "RETRY" : "FAILED", failure.code);
    }
}
async function deliverPasswordReset(id: string, origin: string, sender: ReturnType<typeof gmailTransport>) {
    const job = await db.passwordResetOutbox.findUnique({
        where: { id },
        include: { passwordReset: { include: { user: { select: { id: true, name: true, email: true, status: true } } } } },
    });
    if (!job || job.state !== "SENDING" || job.leaseOwner !== owner)
        return;
    async function record(state: "SENT" | "RETRY" | "FAILED" | "CANCELLED", code: string | null, messageId?: string) {
        await db.$transaction(async tx => {
            const updated = await tx.passwordResetOutbox.updateMany({
                where: { id, state: "SENDING", leaseOwner: owner, leaseUntil: { gt: new Date() } },
                data: {
                    state,
                    lastErrorCode: code,
                    messageId: messageId?.slice(0, 200) ?? null,
                    sentAt: state === "SENT" ? new Date() : null,
                    encryptedPayload: ["SENT", "FAILED", "CANCELLED"].includes(state) ? "" : job!.encryptedPayload,
                    nextAttemptAt: new Date(Date.now() + retryDelay(job!.attempts)),
                    leaseOwner: null,
                    leaseUntil: null,
                },
            });
            if (updated.count) await tx.auditLog.create({
                data: {
                    actorId: job!.passwordReset.user.id,
                    action: `PASSWORD_RESET_EMAIL_${state}`,
                    entityType: "PasswordResetOutbox",
                    entityId: id,
                    details: { attempt: job!.attempts, ...(code ? { code } : {}) },
                },
            });
        });
    }

    const reset = job.passwordReset, user = reset.user;
    if (reset.consumedAt || reset.expiresAt <= new Date() || user.status !== "ACTIVE") {
        await record("CANCELLED", "PASSWORD_RESET_NO_LONGER_ELIGIBLE");
        return;
    }
    let payload;
    try {
        payload = decryptPasswordResetPayload(job.encryptedPayload);
        const link = new URL(payload.link);
        const queryToken = link.searchParams.get("token");
        const fragmentParams = new URLSearchParams(link.hash.slice(1));
        const fragmentToken = fragmentParams.get("token");
        const token = queryToken ?? fragmentToken;
        const queryLink = Boolean(queryToken && link.searchParams.size === 1 && !link.hash);
        const fragmentLink = Boolean(fragmentToken && fragmentParams.size === 1 && !link.search);
        if (payload.to !== user.email || link.origin !== origin || link.pathname !== "/reset-password" || (!queryLink && !fragmentLink) || !token || tokenHash(token) !== reset.tokenHash)
            throw Error();
    } catch {
        await record("FAILED", "EMAIL_PAYLOAD_CONFIGURATION_ERROR");
        return;
    }
    try {
        const info = await sender.transport.sendMail(passwordResetMessage(payload, sender.user, id));
        if (!info.accepted?.length) {
            await record("FAILED", "SMTP_RECIPIENT_NOT_ACCEPTED");
            return;
        }
        await record("SENT", null, info.messageId);
    } catch (error) {
        const failure = mailFailure(error);
        console.error("Password-reset SMTP delivery failed.", { code: failure.code, ...smtpFailureDiagnostics(error) });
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
                    const [resetStorage] = await db.$queryRaw<{ available: boolean }[]>`
                      SELECT to_regclass('public."PasswordReset"') IS NOT NULL
                        AND to_regclass('public."PasswordResetOutbox"') IS NOT NULL AS available
                    `;
                    passwordResetStorageAvailable = resetStorage?.available === true;
                    // Stop expired/accepted/revoked jobs that have not started sending.
                    await db.emailOutbox.updateMany({ where: { state: { in: ["QUEUED", "RETRY"] }, invitation: { OR: [{ state: { in: ["ACCEPTED", "REVOKED"] } }, { expiresAt: { lte: new Date() } }] } }, data: { state: "CANCELLED", lastErrorCode: "INVITATION_NO_LONGER_ELIGIBLE" } });
                    // Retain receipts/state, but remove no-longer-needed encrypted bearer links.
                    await db.emailOutbox.updateMany({ where: { state: { in: ["SENT", "FAILED", "CANCELLED"] }, encryptedPayload: { not: "" }, invitation: { OR: [{ state: { in: ["ACCEPTED", "REVOKED"] } }, { expiresAt: { lte: new Date() } }] } }, data: { encryptedPayload: "" } });
                    await db.emailVerificationOutbox.updateMany({ where: { state: { in: ["QUEUED", "RETRY"] }, verification: { OR: [{ consumedAt: { not: null } }, { expiresAt: { lte: new Date() } }, { user: { status: { not: "ACTIVE" } } }] } }, data: { state: "CANCELLED", encryptedPayload: "", lastErrorCode: "VERIFICATION_NO_LONGER_ELIGIBLE" } });
                    await db.emailVerificationOutbox.updateMany({ where: { state: { in: ["SENT", "FAILED", "CANCELLED"] }, encryptedPayload: { not: "" } }, data: { encryptedPayload: "" } });
                    if (passwordResetStorageAvailable) {
                        await db.passwordResetOutbox.updateMany({ where: { state: { in: ["QUEUED", "RETRY"] }, passwordReset: { OR: [{ consumedAt: { not: null } }, { expiresAt: { lte: new Date() } }, { user: { status: { not: "ACTIVE" } } }] } }, data: { state: "CANCELLED", encryptedPayload: "", lastErrorCode: "PASSWORD_RESET_NO_LONGER_ELIGIBLE" } });
                        await db.passwordResetOutbox.updateMany({ where: { state: { in: ["SENT", "FAILED", "CANCELLED"] }, encryptedPayload: { not: "" } }, data: { encryptedPayload: "" } });
                        await db.passwordReset.deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - 24 * 60 * 60_000) } } });
                    }
                }
                // Exhausted sends whose process died after SMTP acceptance remain ambiguous, not falsely delivered.
                await db.emailOutbox.updateMany({ where: { state: "SENDING", attempts: { gte: 5 }, leaseUntil: { lt: new Date() } }, data: { state: "FAILED", lastErrorCode: "DELIVERY_UNCONFIRMED_AFTER_INTERRUPTION", leaseOwner: null, leaseUntil: null } });
                await db.emailVerificationOutbox.updateMany({ where: { state: "SENDING", attempts: { gte: 5 }, leaseUntil: { lt: new Date() } }, data: { state: "FAILED", lastErrorCode: "DELIVERY_UNCONFIRMED_AFTER_INTERRUPTION", encryptedPayload: "", leaseOwner: null, leaseUntil: null } });
                let kind: "verification" | "passwordReset" | "invitation" | undefined;
                let id: string | undefined;
                const claims = [
                    { kind: "verification" as const, run: claimVerification },
                    ...(passwordResetStorageAvailable ? [{ kind: "passwordReset" as const, run: claimPasswordReset }] : []),
                    { kind: "invitation" as const, run: claim },
                ];
                for (let offset = 0; offset < claims.length; offset += 1) {
                    const index = (queueRotation + offset) % claims.length;
                    id = await claims[index].run();
                    if (id) {
                        kind = claims[index].kind;
                        queueRotation = (index + 1) % claims.length;
                        break;
                    }
                }
                if (!id) queueRotation = (queueRotation + 1) % claims.length;
                heartbeat();
                if (id) {
                    if (kind === "verification") await deliverVerification(id, origin, sender);
                    else if (kind === "passwordReset") await deliverPasswordReset(id, origin, sender);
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
