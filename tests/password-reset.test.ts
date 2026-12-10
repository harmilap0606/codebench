import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { decryptPasswordResetPayload, encryptPasswordResetPayload, newToken, tokenHash, type PasswordResetMailPayload } from "../lib/invitations/core";
import { passwordResetMessage } from "../lib/server/mailer";

const key = randomBytes(32).toString("base64");
const bearer = newToken();
const payload: PasswordResetMailPayload = {
  to: "candidate@example.com",
  name: "Candidate",
  link: `https://codebench.example/reset-password#token=${bearer.token}`,
  expiresAt: "2026-12-06T13:30:00.000Z",
};

test("password reset links are random, hashed, one-time-token shaped values", () => {
  const second = newToken();
  assert.equal(bearer.token.length, 43);
  assert.match(bearer.hash, /^[a-f0-9]{64}$/);
  assert.equal(tokenHash(bearer.token), bearer.hash);
  assert.notEqual(bearer.token, second.token);
});

test("password reset email payloads are encrypted and authenticated", () => {
  const encrypted = encryptPasswordResetPayload(payload, key);
  assert.equal(encrypted.includes(payload.to), false);
  assert.equal(encrypted.includes(payload.link), false);
  assert.equal(encrypted.includes(bearer.token), false);
  assert.deepEqual(decryptPasswordResetPayload(encrypted, key), payload);
  assert.throws(() => decryptPasswordResetPayload(encrypted, randomBytes(32).toString("base64")));
  assert.throws(() => encryptPasswordResetPayload({ ...payload, link: "not a URL" }, key));
});

test("password reset email has a clickable HTML link that preserves its token", () => {
  const message = passwordResetMessage(payload, "no-reply@example.com", "reset-id");
  assert.ok(message.html.includes(`href="${payload.link}"`));
  assert.ok(message.text.includes(payload.link));
});

test("reset page prefers query tokens but still accepts legacy fragment links", () => {
  const page = readFileSync("components/auth/password-recovery.tsx", "utf8");
  assert.ok(page.indexOf("window.location.search") < page.indexOf("window.location.hash"));
  assert.match(page, /window\.history\.replaceState\(null, "", window\.location\.pathname\)/);
  assert.match(page, /resetTokenProcessed\.current/);
  assert.match(page, /addEventListener\("hashchange"/);
});

test("login always exposes self-service password recovery", () => {
  const authPage = readFileSync("components/auth-v2/auth-page.tsx", "utf8");
  assert.match(authPage, /<Link href="\/forgot-password"[\s\S]*?Forgot password\?[\s\S]*?<\/Link>/);
  assert.doesNotMatch(authPage, /Recovery is not available yet|Ask your administrator/);
});

test("reset requests stay enumeration-safe and do not claim delivery when storage is missing", () => {
  const service = readFileSync("lib/server/password-reset.ts", "utf8");
  const route = readFileSync("app/api/auth/password-reset/route.ts", "utf8");
  assert.ok(service.indexOf('to_regclass(\'public."PasswordReset"\')') < service.indexOf("db.user.findUnique"));
  assert.match(service, /throw new ApiError\(503, "Password reset is temporarily unavailable/);
  assert.match(route, /If an account exists for this email/);
  assert.doesNotMatch(route, /requireAdmin/);
});

test("mail worker skips the reset queue until its migration is present", () => {
  const worker = readFileSync("scripts/mail-worker.ts", "utf8");
  assert.match(worker, /passwordResetStorageAvailable = resetStorage\?\.available === true/);
  assert.match(worker, /\.\.\.\(passwordResetStorageAvailable \? \[\{ kind: "passwordReset"/);
  assert.match(worker, /\{ kind: "invitation" as const, run: claim \}/);
});
