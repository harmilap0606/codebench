import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { db } from "./db";
import { ApiError } from "./http";
import { dashboardPath, sessionIsValid, type PublicUser } from "../auth/contracts";
import { dummyPasswordHash, hashPassword, verifyPassword, newSessionToken, validSessionToken, tokenDigest } from "../auth/crypto";
import { queueInitialVerification } from "./email-verification";
const SESSION_MS = 8 * 60 * 60 * 1000;

function cookieSettings() {
  let origin: URL;
  try { origin = new URL(process.env.APP_ORIGIN ?? ""); } catch { throw new ApiError(503, "APP_ORIGIN must be configured for authentication."); }
  const secure = origin.protocol === "https:";
  if (!["http:", "https:"].includes(origin.protocol) || origin.username || origin.password) throw new ApiError(503, "Invalid application origin.");
  // Loopback HTTP is allowed only for this local prototype.
  if (!secure && !["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname)) throw new ApiError(503, "Non-local authentication requires HTTPS.");
  return { name: secure ? "__Host-rl_session" : "rl_session", secure };
}
export function attachSession(response: NextResponse, token: string, expires: Date) {
  const { name, secure } = cookieSettings();
  response.cookies.set(name, token, { httpOnly: true, secure, sameSite: "strict", path: "/", expires });
}
export function clearSession(response: NextResponse) {
  const { name, secure } = cookieSettings();
  response.cookies.set(name, "", { httpOnly: true, secure, sameSite: "strict", path: "/", maxAge: 0 });
}
export function tokenFromRequest(request: NextRequest) { return request.cookies.get(cookieSettings().name)?.value; }

export async function userForToken(token: string | undefined): Promise<PublicUser | null> {
  if (!token || !validSessionToken(token)) return null;
  const session = await db.authSession.findUnique({ where: { tokenHash: tokenDigest(token) }, select: {
    expiresAt: true, revokedAt: true, sessionVersion: true,
    user: { select: { id: true, name: true, email: true, platformRole: true, status: true, emailVerifiedAt: true, sessionVersion: true,
      memberships: { where: { revokedAt: null, organization: { status: "ACTIVE" } }, select: { id: true, organizationId: true, organization: { select: { name: true } } } },
    } },
  } });
  if (!session || !sessionIsValid(session)) return null;
  const u = session.user;
  return { id: u.id, name: u.name, email: u.email, platformRole: u.platformRole, emailVerified: u.emailVerifiedAt !== null,
    memberships: u.memberships.map(m => ({ id: m.id, organizationId: m.organizationId, organizationName: m.organization.name })) };
}
export async function currentUser() {
  const jar = await cookies();
  const token = jar.get("__Host-rl_session")?.value ?? jar.get("rl_session")?.value;
  return userForToken(token);
}
export async function requirePageUser() { const user = await currentUser(); if (!user) redirect("/login"); return user; }
export async function requireApiUser(request: NextRequest) { const user = await userForToken(tokenFromRequest(request)); if (!user) throw new ApiError(401, "Please sign in."); return user; }
export async function requireAdmin(request: NextRequest) { const user = await requireApiUser(request); if (user.platformRole !== "ADMIN") throw new ApiError(403, "Administrator access required."); return user; }

export async function consumeAuthLimit(email: string) {
  const now = Date.now();
  const limits = [
    { identity: "global", window: 60000, maximum: 60 },
    { identity: `account:${email}`, window: 15 * 60000, maximum: 8 },
  ];
  // Counts persist across process/container restarts. Never trust a forwarded IP header here.
  const counts = await db.$transaction(limits.map(limit => {
    const bucket = Math.floor(now / limit.window);
    const key = tokenDigest(`auth:${limit.identity}:${bucket}`);
    return db.authRateLimit.upsert({ where: { key },
      create: { key, attempts: 1, expiresAt: new Date((bucket + 1) * limit.window + 24 * 60 * 60000) },
      update: { attempts: { increment: 1 } }, select: { attempts: true } });
  }));
  if (counts.some((count, i) => count.attempts > limits[i].maximum)) throw new ApiError(429, "Too many authentication attempts. Wait before trying again.");
}
const cryptoState = globalThis as unknown as { recruitlabHashes?: number };
async function withHashSlot<T>(work: () => Promise<T>) {
  const active = cryptoState.recruitlabHashes ?? 0;
  if (active >= 4) throw new ApiError(503, "Sign-in service is busy. Please try again shortly.");
  cryptoState.recruitlabHashes = active + 1;
  try { return await work(); } finally { cryptoState.recruitlabHashes = Math.max(0, (cryptoState.recruitlabHashes ?? 1) - 1); }
}
export async function hashAccountPassword(password: string) {
  return withHashSlot(() => hashPassword(password));
}
async function issueSession(tx: Prisma.TransactionClient, userId: string, sessionVersion: number, action: string) {
  const token = newSessionToken(), expires = new Date(Date.now() + SESSION_MS);
  await tx.authSession.create({ data: { userId, tokenHash: tokenDigest(token), sessionVersion, expiresAt: expires } });
  await tx.auditLog.create({ data: { actorId: userId, action, entityType: "User", entityId: userId } });
  return { token, expires };
}
export async function registerAccount(input: { name: string; email: string; password: string }) {
  cookieSettings();
  await consumeAuthLimit(input.email);
  const passwordHash = await hashAccountPassword(input.password);
  try {
    return await db.$transaction(async tx => {
      // The database default is CANDIDATE. No role field from the browser is accepted.
      const user = await tx.user.create({ data: { name: input.name, email: input.email, passwordHash } });
      await queueInitialVerification(tx, user);
      const session = await issueSession(tx, user.id, user.sessionVersion, "ACCOUNT_REGISTERED");
      return { ...session, redirectTo: "/candidate" };
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new ApiError(409, "Unable to register with those details. Try signing in instead.");
    throw error;
  }
}
export async function loginAccount(input: { email: string; password: string }) {
  cookieSettings();
  await consumeAuthLimit(input.email);
  const user = await db.user.findUnique({ where: { email: input.email } });
  const valid = await withHashSlot(() => verifyPassword(input.password, user?.passwordHash ?? dummyPasswordHash));
  if (!user || !valid || user.status !== "ACTIVE") throw new ApiError(401, "Invalid email or password.");
  const session = await db.$transaction(async tx => {
    const latest = await tx.user.findUnique({ where: { id: user.id } });
    if (!latest || latest.status !== "ACTIVE" || latest.sessionVersion !== user.sessionVersion || latest.passwordHash !== user.passwordHash) throw new ApiError(401, "Please try signing in again.");
    return issueSession(tx, user.id, user.sessionVersion, "ACCOUNT_LOGGED_IN");
  });
  return { ...session, redirectTo: "/dashboard" };
}
export async function changePasswordAccount(userId: string, currentPassword: string, newPassword: string) {
  const user = await db.user.findUnique({ where: { id: userId }, select: { passwordHash: true, sessionVersion: true, status: true } });
  if (!user || user.status !== "ACTIVE") throw new ApiError(401, "Please sign in again.");
  if (!await withHashSlot(() => verifyPassword(currentPassword, user.passwordHash))) {
    throw new ApiError(400, "Current password is incorrect.");
  }
  const passwordHash = await hashAccountPassword(newPassword);
  return db.$transaction(async tx => {
    const now = new Date();
    const changed = await tx.user.updateMany({
      where: { id: userId, status: "ACTIVE", passwordHash: user.passwordHash, sessionVersion: user.sessionVersion },
      data: { passwordHash, sessionVersion: { increment: 1 } },
    });
    if (changed.count !== 1) throw new ApiError(409, "Account changed during this request. Sign in and try again.");
    await tx.authSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } });
    const [resetStorage] = await tx.$queryRaw<{ available: boolean }[]>`
      SELECT to_regclass('public."PasswordReset"') IS NOT NULL
        AND to_regclass('public."PasswordResetOutbox"') IS NOT NULL AS available
    `;
    if (resetStorage?.available) {
      await tx.passwordReset.updateMany({ where: { userId, consumedAt: null }, data: { consumedAt: now } });
      await tx.passwordResetOutbox.updateMany({
        where: { passwordReset: { userId }, state: { in: ["QUEUED", "RETRY", "SENDING"] } },
        data: { state: "CANCELLED", encryptedPayload: "", lastErrorCode: "PASSWORD_CHANGED", leaseOwner: null, leaseUntil: null },
      });
    }
    const session = await issueSession(tx, userId, user.sessionVersion + 1, "ACCOUNT_PASSWORD_CHANGED");
    return session;
  });
}
export async function logoutAccount(token: string | undefined) {
  if (!token || !validSessionToken(token)) return;
  await db.$transaction(async tx => {
    const session = await tx.authSession.findUnique({ where: { tokenHash: tokenDigest(token) }, select: { id: true, userId: true, revokedAt: true } });
    if (!session || session.revokedAt) return;
    await tx.authSession.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
    await tx.auditLog.create({ data: { actorId: session.userId, action: "ACCOUNT_LOGGED_OUT", entityType: "AuthSession", entityId: session.id } });
  });
}
export { dashboardPath };
