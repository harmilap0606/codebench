import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registrationSchema, recruiterAccessReviewSchema, loginSchema, emailSchema, dashboardPath, sessionIsValid } from "../lib/auth/contracts";
import { hashPassword, verifyPassword, newSessionToken, validSessionToken, tokenDigest, dummyPasswordHash } from "../lib/auth/crypto";

test("registration normalizes identity and treats recruiter selection as an approval request", () => {
  const input = { name: " Ada ", email: " ADA@EXAMPLE.COM ", password: "unique sample passphrase", accountType: "CANDIDATE" as const };
  const result = registrationSchema.parse(input);
  assert.equal(result.email, "ada@example.com"); assert.equal(result.name, "Ada");
  for (const field of ["role", "platformRole", "organizationId", "emailVerifiedAt", "passwordHash"]) assert.equal(registrationSchema.safeParse({ ...input, [field]: "ADMIN" }).success, false);
  assert.equal(registrationSchema.safeParse({ ...input, accountType: "RECRUITER", organizationName: " Acme " }).success, true);
  assert.equal(registrationSchema.safeParse({ ...input, accountType: "RECRUITER" }).success, false);
  assert.equal(registrationSchema.safeParse({ ...input, organizationName: "Acme" }).success, false);
});
test("password and email bounds reject invalid input", () => {
  assert.equal(registrationSchema.safeParse({ name: "A", email: "a@example.com", password: "short", accountType: "CANDIDATE" }).success, false);
  assert.equal(loginSchema.safeParse({ email: "a@example.com", password: "x".repeat(129) }).success, false);
  assert.equal(emailSchema.safeParse("not an email").success, false);
});
test("recruiter approval requires an explicit organization and rejects extra fields", () => {
  const organizationId = "72137213-7213-4213-8213-721372137213";
  assert.equal(recruiterAccessReviewSchema.safeParse({ decision: "APPROVE", organizationId }).success, true);
  assert.equal(recruiterAccessReviewSchema.safeParse({ decision: "APPROVE" }).success, false);
  assert.equal(recruiterAccessReviewSchema.safeParse({ decision: "REJECT" }).success, true);
  assert.equal(recruiterAccessReviewSchema.safeParse({ decision: "REJECT", organizationId }).success, false);
  assert.equal(recruiterAccessReviewSchema.safeParse({ decision: "APPROVE", organizationId, platformRole: "ADMIN" }).success, false);
});
test("recruiter access request migration is additive and approval-state constrained", () => {
  const sql = readFileSync("prisma/migrations/20261023000100_recruiter_access_requests/migration.sql", "utf8");
  assert.equal(/\b(DROP|TRUNCATE|DELETE\s+FROM)\b/i.test(sql), false);
  assert.match(sql, /CREATE TABLE "RecruiterAccessRequest"/);
  assert.match(sql, /REFERENCES "User"\("id"\) ON DELETE CASCADE/);
});
test("passwords use unique salts, verify correctly and reject malformed encodings", async () => {
  const password = "test-only long passphrase";
  const a = await hashPassword(password), b = await hashPassword(password);
  assert.notEqual(a, b); assert.ok(!a.includes(password));
  assert.equal(await verifyPassword(password, a), true);
  assert.equal(await verifyPassword("a different password", a), false);
  assert.equal(await verifyPassword(password, a.replace("32768", "999999999")), false);
  assert.equal(await verifyPassword(password, "invalid"), false);
  assert.equal(await verifyPassword(password, dummyPasswordHash), false);
});
test("session tokens are random opaque values and only digests belong in storage", () => {
  const tokens = new Set(Array.from({ length: 20 }, () => newSessionToken())); assert.equal(tokens.size, 20);
  for (const token of tokens) { assert.equal(validSessionToken(token), true); assert.match(tokenDigest(token), /^[0-9a-f]{64}$/); assert.notEqual(tokenDigest(token), token); }
  assert.equal(validSessionToken("forged"), false);
});
test("expired, revoked, disabled and invalidated sessions are rejected", () => {
  const now = new Date("2026-01-01T00:00:00Z");
  const session = { expiresAt: new Date("2026-01-02T00:00:00Z"), revokedAt: null, sessionVersion: 0, user: { status: "ACTIVE", sessionVersion: 0 } };
  assert.equal(sessionIsValid(session, now), true);
  assert.equal(sessionIsValid({ ...session, expiresAt: now }, now), false);
  assert.equal(sessionIsValid({ ...session, revokedAt: now }, now), false);
  assert.equal(sessionIsValid({ ...session, user: { status: "DISABLED", sessionVersion: 0 } }, now), false);
  assert.equal(sessionIsValid({ ...session, user: { status: "ACTIVE", sessionVersion: 1 } }, now), false);
});
test("dashboard destination never grants privileges", () => {
  assert.equal(dashboardPath({ platformRole: "CANDIDATE", memberships: [] }), "/candidate");
  assert.equal(dashboardPath({ platformRole: "CANDIDATE", memberships: [{ id: "m", organizationId: "o", organizationName: "Org" }] }), "/recruiter");
  assert.equal(dashboardPath({ platformRole: "ADMIN", memberships: [] }), "/admin");
});
