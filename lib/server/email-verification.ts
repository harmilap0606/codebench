import "server-only";
import { ApiError } from "./http";
import { db } from "./db";
import { tokenDigest } from "../auth/crypto";
import { encryptVerificationPayload, newToken, publicOrigin, tokenHash } from "../invitations/core";
import type { Prisma } from "@prisma/client";

const VERIFICATION_LIFETIME_MS = 24 * 60 * 60 * 1000;

async function enqueueVerification(tx: Prisma.TransactionClient, user: { id: string; name: string; email: string }) {
  const { token, hash } = newToken();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + VERIFICATION_LIFETIME_MS);
  const link = new URL("/verify-email", publicOrigin());
  link.hash = new URLSearchParams({ token }).toString();

  await tx.emailVerification.updateMany({
    where: { userId: user.id, consumedAt: null },
    data: { consumedAt: now },
  });
  await tx.emailVerificationOutbox.updateMany({
    where: { verification: { userId: user.id }, state: { in: ["QUEUED", "RETRY"] } },
    data: { state: "CANCELLED", encryptedPayload: "", lastErrorCode: "REPLACED_BY_NEW_VERIFICATION" },
  });

  const verification = await tx.emailVerification.create({
    data: { userId: user.id, tokenHash: hash, expiresAt },
  });
  await tx.emailVerificationOutbox.create({
    data: {
      verificationId: verification.id,
      encryptedPayload: encryptVerificationPayload({
        to: user.email,
        name: user.name,
        link: link.toString(),
        expiresAt: expiresAt.toISOString(),
      }),
    },
  });
}

export async function queueInitialVerification(tx: Prisma.TransactionClient, user: { id: string; name: string; email: string }) {
  await enqueueVerification(tx, user);
}

export async function resendEmailVerification(userId: string) {
  const now = Date.now();
  const limits = [
    { identity: "global", window: 60_000, maximum: 60 },
    { identity: `verification:${userId}`, window: 15 * 60_000, maximum: 3 },
  ];
  const counts = await db.$transaction(limits.map(limit => {
    const bucket = Math.floor(now / limit.window);
    const key = tokenDigest(`email-verification:${limit.identity}:${bucket}`);
    return db.authRateLimit.upsert({
      where: { key },
      create: { key, attempts: 1, expiresAt: new Date((bucket + 1) * limit.window + 24 * 60 * 60_000) },
      update: { attempts: { increment: 1 } },
      select: { attempts: true },
    });
  }));
  if (counts.some((count, index) => count.attempts > limits[index].maximum)) {
    throw new ApiError(429, "Too many verification emails requested. Please wait before trying again.");
  }

  return db.$transaction(async tx => {
    const user = await tx.user.findUnique({ where: { id: userId }, select: { id: true, name: true, email: true, status: true, emailVerifiedAt: true } });
    if (!user || user.status !== "ACTIVE") throw new ApiError(401, "Please sign in again.");
    if (user.emailVerifiedAt) return { alreadyVerified: true };
    await enqueueVerification(tx, user);
    await tx.auditLog.create({ data: { actorId: user.id, action: "EMAIL_VERIFICATION_QUEUED", entityType: "User", entityId: user.id } });
    return { alreadyVerified: false };
  });
}

export async function confirmEmailVerification(token: string) {
  const bucket = Math.floor(Date.now() / 60_000);
  const limitKey = tokenDigest(`email-verification-confirm:${bucket}`);
  const attempts = await db.authRateLimit.upsert({
    where: { key: limitKey },
    create: { key: limitKey, attempts: 1, expiresAt: new Date((bucket + 1) * 60_000 + 24 * 60 * 60_000) },
    update: { attempts: { increment: 1 } },
    select: { attempts: true },
  });
  if (attempts.attempts > 120) throw new ApiError(429, "Too many verification attempts. Please wait before trying again.");
  const now = new Date();
  const hash = tokenHash(token);
  return db.$transaction(async tx => {
    const verification = await tx.emailVerification.findUnique({
      where: { tokenHash: hash },
      include: { user: { select: { id: true, status: true, emailVerifiedAt: true } } },
    });
    if (!verification) throw new ApiError(400, "This verification link is invalid or has already been used.");
    if (verification.consumedAt || verification.expiresAt <= now) {
      throw new ApiError(410, "This verification link has expired or has already been used. Request a new one.");
    }
    if (verification.user.status !== "ACTIVE") throw new ApiError(403, "This account cannot be verified.");

    const consumed = await tx.emailVerification.updateMany({
      where: { id: verification.id, consumedAt: null, expiresAt: { gt: now } },
      data: { consumedAt: now },
    });
    if (!consumed.count) throw new ApiError(410, "This verification link has expired or has already been used. Request a new one.");
    if (verification.user.emailVerifiedAt) return { verified: true };
    await tx.user.update({ where: { id: verification.user.id }, data: { emailVerifiedAt: now } });
    await tx.emailVerification.updateMany({
      where: { userId: verification.user.id, consumedAt: null },
      data: { consumedAt: now },
    });
    await tx.auditLog.create({
      data: { actorId: verification.user.id, action: "EMAIL_VERIFIED", entityType: "User", entityId: verification.user.id },
    });
    return { verified: true };
  });
}
