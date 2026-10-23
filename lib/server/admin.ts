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
export async function reviewRecruiterAccessRequest(actorId: string, requestId: string, decision: "APPROVE" | "REJECT", organizationId?: string) {
  return db.$transaction(async tx => {
    await assertAdmin(tx, actorId);
    const [request] = await tx.$queryRaw<{ id: string; userId: string; status: string }[]>`
      SELECT "id", "userId", "status" FROM "RecruiterAccessRequest" WHERE "id" = ${requestId}::uuid FOR UPDATE`;
    if (!request || request.status !== "PENDING") throw new ApiError(404, "Pending recruiter request not found.");
    if (decision === "APPROVE") {
      if (!organizationId) throw new ApiError(400, "Choose an organization to approve recruiter access.");
      const [organization, user] = await Promise.all([
        tx.organization.findUnique({ where: { id: organizationId }, select: { id: true, status: true } }),
        tx.user.findUnique({ where: { id: request.userId }, select: { id: true, status: true, emailVerifiedAt: true } }),
      ]);
      if (!organization || organization.status !== "ACTIVE" || !user || user.status !== "ACTIVE") {
        throw new ApiError(400, "Choose an active organization and an existing active user.");
      }
      if (!user.emailVerifiedAt) throw new ApiError(400, "The requester must verify their email before recruiter access can be approved.");
      const membership = await tx.membership.upsert({
        where: { organizationId_userId: { organizationId, userId: request.userId } },
        create: { organizationId, userId: request.userId, role: "RECRUITER", grantedById: actorId },
        update: { revokedAt: null, grantedAt: new Date(), grantedById: actorId, role: "RECRUITER" },
        select: { id: true },
      });
      await tx.$executeRaw`UPDATE "RecruiterAccessRequest" SET "status" = 'APPROVED', "reviewedAt" = NOW(), "reviewedById" = ${actorId}::uuid WHERE "id" = ${requestId}::uuid`;
      await tx.auditLog.create({ data: { actorId, organizationId, action: "RECRUITER_GRANTED", entityType: "Membership", entityId: membership.id } });
    } else {
      await tx.$executeRaw`UPDATE "RecruiterAccessRequest" SET "status" = 'REJECTED', "reviewedAt" = NOW(), "reviewedById" = ${actorId}::uuid WHERE "id" = ${requestId}::uuid`;
    }
    await tx.auditLog.create({ data: { actorId, action: decision === "APPROVE" ? "RECRUITER_ACCESS_REQUEST_APPROVED" : "RECRUITER_ACCESS_REQUEST_REJECTED", entityType: "RecruiterAccessRequest", entityId: requestId } });
    return { id: requestId, status: decision === "APPROVE" ? "APPROVED" : "REJECTED" };
  });
}
