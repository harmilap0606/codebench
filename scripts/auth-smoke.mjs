// Run ONLY against your local prototype: creates and then disables a synthetic QA
// candidate. Does not bootstrap an admin or send email. Never prints a password/token.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { checkConnectionUrl, safeErrorCode } from "./db-safety.mjs";
const base = "http://127.0.0.1:3000"; // Inside the web container.
const origin = process.env.APP_ORIGIN;
const email = `qa-${randomBytes(10).toString("hex")}@recruitlab.invalid`;
const password = randomBytes(24).toString("base64url");
const db = new PrismaClient();
let userId, cookie;
async function request(path, { method = "GET", payload, session = cookie, requestOrigin = origin } = {}) {
  return fetch(base + path, { method, redirect: "manual", signal: AbortSignal.timeout(30000),
    headers: { ...(requestOrigin ? { Origin: requestOrigin } : {}), ...(session ? { Cookie: session } : {}), ...(payload ? { "Content-Type": "application/json" } : {}) },
    ...(payload ? { body: JSON.stringify(payload) } : {}) });
}
try {
  checkConnectionUrl(process.env.DATABASE_URL, "recruitlab_app", "recruitlab");
  assert.ok(origin && ["http://127.0.0.1:3001", "http://localhost:3001"].includes(origin), "This smoke test is restricted to the local Docker development origin.");
  assert.equal((await request("/api/auth/me", { session: "" })).status, 401);
  assert.equal((await request("/api/admin/organizations", { method: "POST", payload: { name: "Denied" }, session: "" })).status, 401);
  assert.equal((await request("/api/auth/register", { method: "POST", payload: { name: "QA", email, password, platformRole: "ADMIN" }, session: "" })).status, 400);
  const registration = await request("/api/auth/register", { method: "POST", payload: { name: "Synthetic QA candidate", email, password }, session: "" });
  assert.equal(registration.status, 201, "Registration should succeed.");
  const header = registration.headers.get("set-cookie") ?? "";
  assert.match(header, /HttpOnly/i); assert.match(header, /SameSite=Strict/i);
  cookie = header.split(";")[0]; assert.ok(cookie.startsWith("rl_session="));
  const meResponse = await request("/api/auth/me"); assert.equal(meResponse.status, 200);
  const me = await meResponse.json(); userId = me.user.id;
  assert.equal(me.user.platformRole, "CANDIDATE"); assert.equal(me.user.memberships.length, 0);
  assert.equal("passwordHash" in me.user, false); assert.equal("tokenHash" in me.user, false);
  assert.equal((await request("/api/admin/organizations", { method: "POST", payload: { name: "Denied" } })).status, 403);
  assert.equal((await request("/api/admin/memberships", { method: "POST", payload: { organizationId: "00000000-0000-4000-8000-000000000001", email } })).status, 403);
  const adminPage = await request("/admin"); assert.ok([303, 307, 308].includes(adminPage.status));
  assert.equal((await request("/candidate")).status, 200);
  assert.equal((await request("/api/auth/logout", { method: "POST", requestOrigin: "https://attacker.invalid" })).status, 403);
  assert.equal((await request("/api/auth/logout", { method: "POST" })).status, 200);
  assert.equal((await request("/api/auth/me")).status, 401);
  cookie = undefined;
  assert.equal((await request("/api/auth/login", { method: "POST", payload: { email, password: "wrong password" } })).status, 401);
  const login = await request("/api/auth/login", { method: "POST", payload: { email, password } }); assert.equal(login.status, 200);
  cookie = (login.headers.get("set-cookie") ?? "").split(";")[0];
  assert.equal((await request("/api/auth/me")).status, 200);
  assert.equal((await request("/api/auth/logout", { method: "POST" })).status, 200);
  console.log("PASS: registration, candidate-only defaults, opaque session cookie, login/logout, CSRF rejection, and admin access denial.");
} catch (error) {
  console.error(`Authentication smoke test failed. Code: ${safeErrorCode(error)}.`);
  if (error instanceof assert.AssertionError) console.error(error.message);
  process.exitCode = 1;
} finally {
  try {
    // Synthetic rows are retained for audit; disable the account and revoke sessions.
    const user = userId ? { id: userId } : await db.user.findUnique({ where: { email }, select: { id: true } });
    if (user) {
      await db.$transaction(async tx => {
        await tx.user.update({ where: { id: user.id }, data: { status: "DISABLED", sessionVersion: { increment: 1 } } });
        await tx.authSession.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
        await tx.auditLog.create({ data: { actorId: user.id, action: "QA_ACCOUNT_DISABLED", entityType: "User", entityId: user.id } });
      });
      console.log("Synthetic QA candidate disabled and its sessions revoked; audit records retained.");
    }
  } catch { console.error("QA cleanup failed. Review synthetic QA users before shared use."); process.exitCode = 1; }
  await db.$disconnect();
}
