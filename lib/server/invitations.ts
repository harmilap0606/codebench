import "server-only";
import { Prisma } from "@prisma/client";
import type { PublicUser } from "../auth/contracts";
import { db } from "./db";
import { ApiError } from "./http";
import { assertScope } from "./authoring";
import { newToken, tokenHash, encryptPayload, publicOrigin, effectiveExpiry, isWithinResendCooldown, type MailPayload } from "../invitations/core";
function configuredOrigin() { try {
    return publicOrigin();
}
catch {
    throw new ApiError(503, "Invitation email configuration is incomplete or does not match the application origin.");
} }
async function lockVersion(tx: Prisma.TransactionClient, id: string) { await tx.$queryRaw `SELECT id FROM "AssessmentVersion" WHERE id=${id}::uuid FOR UPDATE`; }
async function loadInvitationVersion(tx: Prisma.TransactionClient, user: PublicUser, id: string) {
    const version = await tx.assessmentVersion.findUnique({ where: { id }, select: { state: true, title: true, closesAt: true, assessment: { select: { organizationId: true, ownerId: true, archivedAt: true, organization: { select: { name: true } } } } } });
    if (!version || version.assessment.archivedAt)
        throw new ApiError(404, "Assessment workspace not found.");
    await assertScope(tx, user.id, version.assessment.organizationId, version.assessment.ownerId);
    return version;
}
async function published(tx: Prisma.TransactionClient, user: PublicUser, id: string) { const v = await loadInvitationVersion(tx, user, id); if (v.state !== "PUBLISHED")
    throw new ApiError(409, "Publish a validated assessment version before inviting candidates."); return v; }
const mailSelect = { state: true, attempts: true, lastErrorCode: true, sentAt: true, createdAt: true } satisfies Prisma.EmailOutboxSelect;
const txOptions = { timeout: 15000, maxWait: 10000 };
function safeInvitation(i: {
    id: string;
    email: string;
    state: string;
    generation: number;
    expiresAt: Date;
    acceptedAt: Date | null;
    revokedAt: Date | null;
    createdAt: Date;
    emails: {
        state: string;
        attempts: number;
        lastErrorCode: string | null;
        sentAt: Date | null;
        createdAt: Date;
    }[];
}) { return { id: i.id, email: i.email, state: i.state === "PENDING" && i.expiresAt <= new Date() ? "EXPIRED" : i.state, generation: i.generation, expiresAt: i.expiresAt, acceptedAt: i.acceptedAt, revokedAt: i.revokedAt, createdAt: i.createdAt, delivery: i.emails[0] ?? null }; }
export async function listInvitations(user: PublicUser, id: string) { return db.$transaction(async (tx) => { await loadInvitationVersion(tx, user, id); const rows = await tx.invitation.findMany({ where: { assessmentVersionId: id }, include: { emails: { orderBy: { generation: "desc" }, take: 1, select: mailSelect } }, orderBy: { createdAt: "desc" }, take: 100 }); return { invitations: rows.map(safeInvitation) }; }, txOptions); }
function payload(to: string, title: string, organization: string, origin: string, token: string, expiresAt: Date): MailPayload { return { to, title, organization, link: `${origin}/invitations/accept#token=${token}`, expiresAt: expiresAt.toISOString() }; }
async function mailBudget(tx: Prisma.TransactionClient, organizationId: string, amount: number) {
    await tx.$queryRaw `SELECT pg_advisory_xact_lock(hashtext(${"recruitlab-mail-budget:" + organizationId}))::text`;
    const count = await tx.emailOutbox.count({ where: { createdAt: { gte: new Date(Date.now() - 86400000) }, invitation: { assessmentVersion: { assessment: { organizationId } } } } });
    if (count + amount > 100)
        throw new ApiError(429, "Organization email budget reached. This prototype permits 100 invitation emails per 24 hours, including resends.");
}
export async function createInvitations(user: PublicUser, id: string, emails: string[], hours: number) {
    const origin = configuredOrigin();
    return db.$transaction(async (tx) => {
        await lockVersion(tx, id);
        const v = await published(tx, user, id);
        let expiresAt: Date;
        try {
            expiresAt = effectiveExpiry(hours, v.closesAt);
        }
        catch {
            throw new ApiError(400, "Assessment is already closed.");
        }
        const already = await tx.invitation.findMany({ where: { assessmentVersionId: id, email: { in: emails } }, select: { email: true } });
        const newCount = emails.filter(e => !already.some(i => i.email === e)).length;
        await mailBudget(tx, v.assessment.organizationId, newCount);
        const count = await tx.invitation.count({ where: { assessmentVersionId: id } });
        if (count + newCount > 100)
            throw new ApiError(400, "This prototype supports up to 100 invitations per published version.");
        const created: string[] = [], existing: string[] = [];
        for (const email of emails) {
            const found = await tx.invitation.findUnique({ where: { assessmentVersionId_email: { assessmentVersionId: id, email } } });
            if (found) {
                existing.push(email);
                continue;
            }
            const secret = newToken();
            const invitation = await tx.invitation.create({ data: { assessmentVersionId: id, invitedById: user.id, email, tokenHash: secret.hash, expiresAt } });
            await tx.emailOutbox.create({ data: { invitationId: invitation.id, generation: 1, encryptedPayload: encryptPayload(payload(email, v.title, v.assessment.organization.name, origin, secret.token, expiresAt)) } });
            created.push(email);
        }
        await tx.auditLog.create({ data: { actorId: user.id, organizationId: v.assessment.organizationId, action: "ASSESSMENT_INVITATIONS_QUEUED", entityType: "AssessmentVersion", entityId: id, details: { createdCount: created.length, existingCount: existing.length } } });
        return { created, existing };
    }, txOptions);
}
export async function resendInvitation(user: PublicUser, versionId: string, id: string, hours: number) {
    const origin = configuredOrigin();
    return db.$transaction(async (tx) => {
        await lockVersion(tx, versionId);
        const v = await published(tx, user, versionId);
        await tx.$queryRaw `SELECT id FROM "Invitation" WHERE id=${id}::uuid FOR UPDATE`;
        const inv = await tx.invitation.findUnique({ where: { id } });
        if (!inv || inv.assessmentVersionId !== versionId)
            throw new ApiError(404, "Invitation not found.");
        if (inv.state === "ACCEPTED")
            throw new ApiError(409, "Invitation already accepted. Do not resend it.");
        // Avoid rapid resend loops; expiry alone is not a throttle.
        await mailBudget(tx, v.assessment.organizationId, 1);
        const latest = await tx.emailOutbox.findFirst({ where: { invitationId: id }, orderBy: { generation: "desc" } });
        if (latest) {
            const [clock] = await tx.$queryRaw<Array<{ databaseNow: Date }>>`SELECT clock_timestamp() AS "databaseNow"`;
            if (isWithinResendCooldown(latest.createdAt, clock.databaseNow))
                throw new ApiError(429, "Wait one minute before resending an invitation.");
        }
        let expiresAt: Date;
        try {
            expiresAt = effectiveExpiry(hours, v.closesAt);
        }
        catch {
            throw new ApiError(400, "Assessment is already closed.");
        }
        const secret = newToken();
        const generation = inv.generation + 1;
        await tx.invitation.update({ where: { id }, data: { generation, tokenHash: secret.hash, invitedById: user.id, state: "PENDING", expiresAt, candidateId: null, acceptedAt: null, revokedAt: null } });
        await tx.emailOutbox.updateMany({ where: { invitationId: id, state: { in: ["QUEUED", "RETRY", "SENDING"] } }, data: { state: "CANCELLED", leaseOwner: null, leaseUntil: null, lastErrorCode: "SUPERSEDED" } });
        await tx.emailOutbox.create({ data: { invitationId: id, generation, encryptedPayload: encryptPayload(payload(inv.email, v.title, v.assessment.organization.name, origin, secret.token, expiresAt)) } });
        await tx.auditLog.create({ data: { actorId: user.id, organizationId: v.assessment.organizationId, action: "ASSESSMENT_INVITATION_RESENT", entityType: "Invitation", entityId: id, details: { generation } } });
        return { id };
    }, txOptions);
}
export async function revokeInvitation(user: PublicUser, versionId: string, id: string) {
    return db.$transaction(async (tx) => {
        await lockVersion(tx, versionId);
        const v = await published(tx, user, versionId);
        await tx.$queryRaw `SELECT id FROM "Invitation" WHERE id=${id}::uuid FOR UPDATE`;
        const inv = await tx.invitation.findUnique({ where: { id } });
        if (!inv || inv.assessmentVersionId !== versionId)
            throw new ApiError(404, "Invitation not found.");
        if (inv.state !== "REVOKED") {
            await tx.invitation.update({ where: { id }, data: { state: "REVOKED", revokedAt: new Date() } });
            await tx.emailOutbox.updateMany({ where: { invitationId: id, state: { in: ["QUEUED", "RETRY", "SENDING"] } }, data: { state: "CANCELLED", leaseOwner: null, leaseUntil: null, lastErrorCode: "INVITATION_REVOKED" } });
            await tx.auditLog.create({ data: { actorId: user.id, organizationId: v.assessment.organizationId, action: "ASSESSMENT_INVITATION_REVOKED", entityType: "Invitation", entityId: id } });
        }
        return { id };
    }, txOptions);
}
async function eligibleRecipient(tx: Prisma.TransactionClient, user: PublicUser, hash: string) {
    const inv = await tx.invitation.findUnique({ where: { tokenHash: hash }, include: { assessmentVersion: { include: { assessment: { include: { organization: true } } } } } });
    const current = await tx.user.findUnique({ where: { id: user.id }, select: { status: true, email: true } });
    if (!inv || !current || current.status !== "ACTIVE" || current.email !== inv.email || inv.state === "REVOKED" || inv.expiresAt <= new Date() || inv.assessmentVersion.state !== "PUBLISHED" || inv.assessmentVersion.assessment.archivedAt || inv.assessmentVersion.assessment.organization.status !== "ACTIVE")
        throw new ApiError(404, "Invitation unavailable. Sign in with the invited email, or request a new invitation if expired or revoked.");
    if (inv.candidateId && inv.candidateId !== user.id)
        throw new ApiError(404, "Invitation unavailable.");
    return inv;
}
export async function inspectInvitation(user: PublicUser, token: string) { return db.$transaction(async (tx) => { const i = await eligibleRecipient(tx, user, tokenHash(token)); return { title: i.assessmentVersion.title, organization: i.assessmentVersion.assessment.organization.name, durationMinutes: i.assessmentVersion.durationMinutes, maximumMarks: i.assessmentVersion.targetMarks.toFixed(2), expiresAt: i.expiresAt, state: i.state }; }, txOptions); }
export async function acceptInvitation(user: PublicUser, token: string) {
    return db.$transaction(async (tx) => {
        const hash = tokenHash(token);
        await tx.$queryRaw `SELECT id FROM "Invitation" WHERE "tokenHash"=${hash} FOR UPDATE`;
        const inv = await eligibleRecipient(tx, user, hash);
        if (inv.state === "ACCEPTED")
            return { id: inv.id };
        if (inv.assessmentVersion.closesAt && inv.assessmentVersion.closesAt <= new Date())
            throw new ApiError(409, "Assessment is closed.");
        await tx.invitation.update({ where: { id: inv.id }, data: { state: "ACCEPTED", candidateId: user.id, acceptedAt: new Date() } });
        // Possession of the email link plus a matching authenticated email is verification evidence.
        const verified = await tx.user.updateMany({ where: { id: user.id, email: inv.email, emailVerifiedAt: null }, data: { emailVerifiedAt: new Date() } });
        if (verified.count) await tx.emailVerification.updateMany({ where: { userId: user.id, consumedAt: null }, data: { consumedAt: new Date() } });
        await tx.auditLog.create({ data: { actorId: user.id, organizationId: inv.assessmentVersion.assessment.organizationId, action: "ASSESSMENT_INVITATION_ACCEPTED", entityType: "Invitation", entityId: inv.id } });
        return { id: inv.id };
    }, txOptions);
}
export async function candidateAssignments(user: PublicUser) { return db.invitation.findMany({ where: { candidateId: user.id, state: "ACCEPTED", assessmentVersion: { state: "PUBLISHED", assessment: { archivedAt: null, organization: { status: "ACTIVE" } } } }, select: { id: true, acceptedAt: true, attempt: { select: { id: true, state: true } }, assessmentVersion: { select: { title: true, version: true, durationMinutes: true, opensAt: true, closesAt: true, targetMarks: true, assessment: { select: { organization: { select: { name: true } } } } } } }, orderBy: { acceptedAt: "desc" }, take: 100 }); }
export async function candidateAssessment(user: PublicUser, id: string) {
    return db.$transaction(async (tx) => {
        const inv = await tx.invitation.findUnique({ where: { id }, include: { assessmentVersion: { select: { state: true, version: true, title: true, durationMinutes: true, targetMarks: true, supportedLanguages: true, opensAt: true, closesAt: true, assessment: { select: { archivedAt: true, organization: { select: { name: true, status: true } } } } } } } });
        const current = await tx.user.findUnique({ where: { id: user.id }, select: { status: true, email: true } });
        if (!inv || inv.state !== "ACCEPTED" || inv.candidateId !== user.id || current?.status !== "ACTIVE" || current.email !== inv.email || inv.assessmentVersion.state !== "PUBLISHED" || inv.assessmentVersion.assessment.archivedAt || inv.assessmentVersion.assessment.organization.status !== "ACTIVE")
            throw new ApiError(404, "Assigned assessment not found.");
        const v = inv.assessmentVersion;
        return { invitationId: id, version: v.version, organization: v.assessment.organization.name, opensAt: v.opensAt, closesAt: v.closesAt, assessment: { title: v.title, durationMinutes: v.durationMinutes, totalMarks: v.targetMarks.toFixed(2), supportedLanguages: v.supportedLanguages } };
    }, txOptions);
}
