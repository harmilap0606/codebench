import "server-only";
import { ApiError } from "./http";
import { db } from "./db";
import { hashAccountPassword } from "./auth";
import { tokenDigest } from "../auth/crypto";
import { encryptPasswordResetPayload, newToken, publicOrigin, tokenHash } from "../invitations/core";

const RESET_LIFETIME_MS = 30 * 60 * 1000;

async function ensureResetStorage() {
  const [storage] = await db.$queryRaw<{ resetAvailable: boolean; outboxAvailable: boolean }[]>`
    SELECT to_regclass('public."PasswordReset"') IS NOT NULL AS "resetAvailable",
      to_regclass('public."PasswordResetOutbox"') IS NOT NULL AS "outboxAvailable"
  `;
  if (!storage?.resetAvailable || !storage.outboxAvailable) {
    throw new ApiError(503, "Password reset is temporarily unavailable. Please try again later.");
  }
}

async function consumeResetLimit(limits: { identity: string; window: number; maximum: number }[], action: string) {
  const now = Date.now();
  const counts = await db.$transaction(limits.map(limit => {
    const bucket = Math.floor(now / limit.window);
    const key = tokenDigest(`password-reset-${action}:${limit.identity}:${bucket}`);
    return db.authRateLimit.upsert({
      where: { key },
      create: { key, attempts: 1, expiresAt: new Date((bucket + 1) * limit.window + 24 * 60 * 60_000) },
      update: { attempts: { increment: 1 } },
      select: { attempts: true },
    });
  }));
  if (counts.some((count, index) => count.attempts > limits[index].maximum)) {
    throw new ApiError(429, "Too many password reset requests. Please wait before trying again.");
  }
}

export async function requestPasswordReset(email: string) {
  const origin = publicOrigin();
  await consumeResetLimit([
    { identity: "global", window: 60_000, maximum: 60 },
    { identity: `email:${email}`, window: 15 * 60_000, maximum: 3 },
  ], "request");
  await ensureResetStorage();

  const user = await db.user.findUnique({ where: { email }, select: { id: true } });
  if (!user) return;

  const { token, hash } = newToken();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + RESET_LIFETIME_MS);
  const link = new URL("/reset-password", origin);
  link.hash = new URLSearchParams({ token }).toString();

  await db.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id}::uuid FOR UPDATE`;
    const current = await tx.user.findUnique({ where: { id: user.id }, select: { id: true, name: true, email: true, status: true } });
    if (!current || current.status !== "ACTIVE") return;

    await tx.passwordReset.updateMany({
      where: { userId: current.id, consumedAt: null },
      data: { consumedAt: now },
    });
    await tx.passwordResetOutbox.updateMany({
      where: { passwordReset: { userId: current.id }, state: { in: ["QUEUED", "RETRY", "SENDING"] } },
      data: { state: "CANCELLED", encryptedPayload: "", lastErrorCode: "REPLACED_BY_NEW_RESET", leaseOwner: null, leaseUntil: null },
    });
    const reset = await tx.passwordReset.create({
      data: { userId: current.id, tokenHash: hash, expiresAt },
    });
    await tx.passwordResetOutbox.create({
      data: {
        passwordResetId: reset.id,
        encryptedPayload: encryptPasswordResetPayload({
          to: current.email,
          name: current.name,
          link: link.toString(),
          expiresAt: expiresAt.toISOString(),
        }),
      },
    });
    await tx.auditLog.create({
      data: { actorId: current.id, action: "PASSWORD_RESET_EMAIL_QUEUED", entityType: "User", entityId: current.id },
    });
  });
}

export async function completePasswordReset(token: string, newPassword: string) {
  await ensureResetStorage();
  const hash = tokenHash(token);
  await consumeResetLimit([
    { identity: "global", window: 60_000, maximum: 120 },
    { identity: `token:${hash}`, window: 60_000, maximum: 8 },
  ], "confirm");

  const reset = await db.passwordReset.findUnique({
    where: { tokenHash: hash },
    include: { user: { select: { id: true, status: true, sessionVersion: true } } },
  });
  if (!reset) throw new ApiError(400, "This password reset link is invalid or has already been used.");
  if (reset.consumedAt || reset.expiresAt <= new Date()) {
    throw new ApiError(410, "This password reset link has expired or has already been used. Request a new one.");
  }
  if (reset.user.status !== "ACTIVE") throw new ApiError(403, "This account cannot reset its password.");

  const passwordHash = await hashAccountPassword(newPassword);
  const now = new Date();
  return db.$transaction(async tx => {
    const consumed = await tx.passwordReset.updateMany({
      where: { id: reset.id, consumedAt: null, expiresAt: { gt: now } },
      data: { consumedAt: now },
    });
    if (consumed.count !== 1) throw new ApiError(410, "This password reset link has expired or has already been used. Request a new one.");

    const changed = await tx.user.updateMany({
      where: { id: reset.user.id, status: "ACTIVE", sessionVersion: reset.user.sessionVersion },
      data: { passwordHash, sessionVersion: { increment: 1 } },
    });
    if (changed.count !== 1) throw new ApiError(409, "Account changed during this request. Request a new password reset link.");

    await tx.authSession.updateMany({ where: { userId: reset.user.id, revokedAt: null }, data: { revokedAt: now } });
    await tx.passwordReset.updateMany({
      where: { userId: reset.user.id, consumedAt: null },
      data: { consumedAt: now },
    });
    await tx.passwordResetOutbox.updateMany({
      where: { passwordReset: { userId: reset.user.id }, state: { in: ["QUEUED", "RETRY", "SENDING"] } },
      data: { state: "CANCELLED", encryptedPayload: "", lastErrorCode: "PASSWORD_RESET_COMPLETED", leaseOwner: null, leaseUntil: null },
    });
    await tx.auditLog.create({
      data: { actorId: reset.user.id, action: "ACCOUNT_PASSWORD_RESET", entityType: "User", entityId: reset.user.id },
    });
    return { reset: true };
  });
}
