import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { ApiError } from "./http";
async function assertAdmin(tx: Prisma.TransactionClient, actorId: string) {
  const actor = await tx.user.findUnique({ where: { id: actorId }, select: { platformRole: true, status: true } });
  if (actor?.status !== "ACTIVE" || actor.platformRole !== "ADMIN") throw new ApiError(403, "Administrator access required.");
}
export async function createOrganization(actorId: string, name: string) {
  return db.$transaction(async tx => {
    await assertAdmin(tx, actorId);
    const organization = await tx.organization.create({ data: { name, createdById: actorId }, select: { id: true, name: true } });
    await tx.auditLog.create({ data: { actorId, organizationId: organization.id, action: "ORGANIZATION_CREATED", entityType: "Organization", entityId: organization.id } });
    return organization;
  });
}
export async function grantRecruiter(actorId: string, organizationId: string, email: string) {
  return db.$transaction(async tx => {
    await assertAdmin(tx, actorId);
    const [organization, user] = await Promise.all([
      tx.organization.findUnique({ where: { id: organizationId } }),
      tx.user.findUnique({ where: { email }, select: { id: true, status: true } }),
    ]);
    if (!organization || organization.status !== "ACTIVE" || !user || user.status !== "ACTIVE") throw new ApiError(400, "Choose an active organization and an existing active user.");
    const membership = await tx.membership.upsert({ where: { organizationId_userId: { organizationId, userId: user.id } },
      create: { organizationId, userId: user.id, role: "RECRUITER", grantedById: actorId },
      update: { revokedAt: null, grantedAt: new Date(), grantedById: actorId, role: "RECRUITER" },
      select: { id: true, organizationId: true, userId: true } });
    await tx.auditLog.create({ data: { actorId, organizationId, action: "RECRUITER_GRANTED", entityType: "Membership", entityId: membership.id } });
    return membership;
  });
}
export async function revokeRecruiter(actorId: string, membershipId: string) {
  return db.$transaction(async tx => {
    await assertAdmin(tx, actorId);
    const membership = await tx.membership.findUnique({ where: { id: membershipId } });
    if (!membership) throw new ApiError(404, "Recruiter membership not found.");
    if (membership.revokedAt) return;
    await tx.membership.update({ where: { id: membershipId }, data: { revokedAt: new Date() } });
    await tx.auditLog.create({ data: { actorId, organizationId: membership.organizationId, action: "RECRUITER_REVOKED", entityType: "Membership", entityId: membershipId } });
  });
}

export async function updateOrganization(
  actorId: string,
  organizationId: string,
  input: { name?: string; status?: "ACTIVE" | "DISABLED" },
) {
  return db.$transaction(async tx => {
    await assertAdmin(tx, actorId);
    const existing = await tx.organization.findUnique({ where: { id: organizationId } });
    if (!existing) throw new ApiError(404, "Organization not found.");

    const data: { name?: string; status?: "ACTIVE" | "DISABLED" } = {};
    if (input.name !== undefined) data.name = input.name.trim();
    if (input.status !== undefined) data.status = input.status;

    const updated = await tx.organization.update({
      where: { id: organizationId },
      data,
      select: { id: true, name: true, status: true },
    });

    const action =
      input.status && input.status !== existing.status
        ? input.status === "DISABLED"
          ? "ORGANIZATION_DISABLED"
          : "ORGANIZATION_ENABLED"
        : "ORGANIZATION_UPDATED";

    await tx.auditLog.create({
      data: {
        actorId,
        organizationId,
        action,
        entityType: "Organization",
        entityId: organizationId,
        details: { name: updated.name, status: updated.status },
      },
    });
    return updated;
  });
}

export async function setUserStatus(
  actorId: string,
  targetUserId: string,
  status: "ACTIVE" | "DISABLED",
) {
  return db.$transaction(async tx => {
    await assertAdmin(tx, actorId);
    if (actorId === targetUserId && status === "DISABLED") {
      throw new ApiError(400, "You cannot disable your own administrator account.");
    }
    const existing = await tx.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, status: true },
    });
    if (!existing) throw new ApiError(404, "User not found.");

    const updated = await tx.user.update({
      where: { id: targetUserId },
      data: {
        status,
        ...(status === "DISABLED" ? { sessionVersion: { increment: 1 } } : {}),
      },
      select: { id: true, status: true },
    });

    if (status === "DISABLED") {
      await tx.authSession.updateMany({
        where: { userId: targetUserId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    await tx.auditLog.create({
      data: {
        actorId,
        action: status === "DISABLED" ? "USER_DISABLED" : "USER_ENABLED",
        entityType: "User",
        entityId: targetUserId,
        details: { status },
      },
    });
    return updated;
  });
}

export async function reviewRecruiterAccessRequest(
  actorId: string,
  requestId: string,
  decision: "APPROVED" | "REJECTED",
) {
  return db.$transaction(async tx => {
    await assertAdmin(tx, actorId);
    const req = await tx.recruiterAccessRequest.findUnique({
      where: { id: requestId },
      include: { user: { select: { id: true, status: true } } },
    });
    if (!req) throw new ApiError(404, "Recruiter access request not found.");
    if (req.status !== "PENDING") {
      throw new ApiError(409, "This access request has already been reviewed.");
    }

    await tx.recruiterAccessRequest.update({
      where: { id: requestId },
      data: { status: decision, reviewedAt: new Date(), reviewedById: actorId },
    });

    let organizationId: string | null = null;
    if (decision === "APPROVED") {
      if (req.user.status !== "ACTIVE") {
        throw new ApiError(400, "Cannot approve access for a disabled user.");
      }
      const trimmedOrg = req.organizationName.trim();
      let org = await tx.organization.findFirst({
        where: { name: { equals: trimmedOrg, mode: "insensitive" }, status: "ACTIVE" },
        select: { id: true },
      });
      if (!org) {
        org = await tx.organization.create({
          data: { name: trimmedOrg, createdById: actorId },
          select: { id: true },
        });
      }
      organizationId = org.id;
      await tx.membership.upsert({
        where: { organizationId_userId: { organizationId: org.id, userId: req.userId } },
        create: { organizationId: org.id, userId: req.userId, role: "RECRUITER", grantedById: actorId },
        update: { revokedAt: null, grantedAt: new Date(), grantedById: actorId, role: "RECRUITER" },
      });
    }

    await tx.auditLog.create({
      data: {
        actorId,
        organizationId,
        action: decision === "APPROVED" ? "RECRUITER_REQUEST_APPROVED" : "RECRUITER_REQUEST_REJECTED",
        entityType: "RecruiterAccessRequest",
        entityId: requestId,
        details: { targetUserId: req.userId, organizationName: req.organizationName },
      },
    });
    return { id: requestId, status: decision };
  });
}
