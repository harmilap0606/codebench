import "server-only";
import { randomBytes, scrypt, timingSafeEqual, createHash } from "node:crypto";
const N = 32768, R = 8, P = 3, KEY_BYTES = 64;
function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => scrypt(password, salt, KEY_BYTES,
    { N, r: R, p: P, maxmem: 64 * 1024 * 1024 },
    (error, key) => error ? reject(error) : resolve(key)));
}
export async function hashPassword(password: string) {
  if (password.length < 12 || password.length > 128) throw new Error("Invalid password length.");
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return `scrypt$v1$${N}$${R}$${P}$${salt.toString("hex")}$${key.toString("hex")}`;
}
export async function verifyPassword(password: string, encoded: string) {
  if (!password || password.length > 128) return false;
  const parts = encoded.split("$");
  if (parts.length !== 7 || parts[0] !== "scrypt" || parts[1] !== "v1" || parts[2] !== String(N) || parts[3] !== String(R) || parts[4] !== String(P)
    || !/^[0-9a-f]{32}$/.test(parts[5]) || !/^[0-9a-f]{128}$/.test(parts[6])) return false;
  const key = await derive(password, Buffer.from(parts[5], "hex"));
  return timingSafeEqual(key, Buffer.from(parts[6], "hex"));
}
export function newSessionToken() { return randomBytes(32).toString("base64url"); }
export function validSessionToken(token: string) { return /^[A-Za-z0-9_-]{43}$/.test(token); }
export function tokenDigest(token: string) { return createHash("sha256").update(token).digest("hex"); }
// Valid-format dummy credential to perform the same expensive work for unknown users.
export const dummyPasswordHash = `scrypt$v1$${N}$${R}$${P}$${"00".repeat(16)}$${"00".repeat(64)}`;
