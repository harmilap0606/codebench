import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { emailSchema } from "../auth/contracts";
export const invitationRequest = z.object({ emails: z.array(emailSchema).min(1).max(20), expiresInHours: z.number().int().min(1).max(168).default(72) }).strict().refine(v => new Set(v.emails).size === v.emails.length, "Duplicate recipient emails.");
export const resendRequest = z.object({ expiresInHours: z.number().int().min(1).max(168).default(72) }).strict();
export const mailPayloadSchema = z.object({ to: emailSchema, title: z.string().max(160), organization: z.string().max(160), link: z.string().url().max(2048), expiresAt: z.string().datetime() }).strict();
export type MailPayload = z.infer<typeof mailPayloadSchema>;
export const verificationMailPayloadSchema = z.object({ to: emailSchema, name: z.string().min(1).max(120), link: z.string().url().max(2048), expiresAt: z.string().datetime() }).strict();
export type VerificationMailPayload = z.infer<typeof verificationMailPayloadSchema>;
export const passwordResetMailPayloadSchema = z.object({ to: emailSchema, name: z.string().min(1).max(120), link: z.string().url().max(2048), expiresAt: z.string().datetime() }).strict();
export type PasswordResetMailPayload = z.infer<typeof passwordResetMailPayloadSchema>;
export const tokenRequest = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }).strict();
export function newToken() { const token = randomBytes(32).toString("base64url"); return { token, hash: tokenHash(token) }; }
export function tokenHash(token: string) { return createHash("sha256").update(token).digest("hex"); }
function key(value = process.env.MAIL_OUTBOX_KEY) { if (!value || !/^[A-Za-z0-9+/]{43}=$/.test(value))
    throw new Error("Email outbox key is missing or invalid."); const b = Buffer.from(value, "base64"); if (b.length !== 32)
    throw new Error("Email outbox key must be 32 bytes."); return b; }
function encryptValue(payload: unknown, schema: z.ZodTypeAny, secret?: string) { const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", key(secret), iv); const content = Buffer.concat([cipher.update(JSON.stringify(schema.parse(payload)), "utf8"), cipher.final()]); return ["v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), content.toString("base64")].join(":"); }
function decryptValue<T>(value: string, schema: z.ZodType<T>, secret?: string): T { const [version, iv, tag, content, ...extra] = value.split(":"); if (version !== "v1" || extra.length || !iv || !tag || !content)
    throw new Error("Invalid encrypted mail payload."); const cipher = createDecipheriv("aes-256-gcm", key(secret), Buffer.from(iv, "base64")); cipher.setAuthTag(Buffer.from(tag, "base64")); return schema.parse(JSON.parse(Buffer.concat([cipher.update(Buffer.from(content, "base64")), cipher.final()]).toString("utf8"))); }
export function encryptPayload(payload: MailPayload, value?: string) { return encryptValue(payload, mailPayloadSchema, value); }
export function decryptPayload(value: string, secret?: string): MailPayload { return decryptValue(value, mailPayloadSchema, secret); }
export type InvitationPayloadFailureReason = "PAYLOAD_DECRYPT_OR_SCHEMA_FAILED" | "PAYLOAD_LINK_INVALID" | "PAYLOAD_RECIPIENT_MISMATCH" | "PAYLOAD_ORIGIN_MISMATCH" | "PAYLOAD_PATH_OR_QUERY_MISMATCH" | "PAYLOAD_TOKEN_MISSING" | "PAYLOAD_TOKEN_HASH_MISMATCH";
export type InvitationPayloadValidation =
    | { valid: true; payload: MailPayload }
    | { valid: false; reason: InvitationPayloadFailureReason };
export function validateInvitationPayload(value: string, recipient: string, origin: string, expectedTokenHash: string, secret?: string): InvitationPayloadValidation {
    let payload: MailPayload;
    try {
        payload = decryptPayload(value, secret);
    }
    catch {
        return { valid: false, reason: "PAYLOAD_DECRYPT_OR_SCHEMA_FAILED" };
    }
    let link: URL;
    try {
        link = new URL(payload.link);
    }
    catch {
        return { valid: false, reason: "PAYLOAD_LINK_INVALID" };
    }
    if (payload.to !== recipient)
        return { valid: false, reason: "PAYLOAD_RECIPIENT_MISMATCH" };
    if (link.origin !== origin)
        return { valid: false, reason: "PAYLOAD_ORIGIN_MISMATCH" };
    if (link.pathname !== "/invitations/accept" || link.search)
        return { valid: false, reason: "PAYLOAD_PATH_OR_QUERY_MISMATCH" };
    const token = new URLSearchParams(link.hash.slice(1)).get("token");
    if (!token)
        return { valid: false, reason: "PAYLOAD_TOKEN_MISSING" };
    if (tokenHash(token) !== expectedTokenHash)
        return { valid: false, reason: "PAYLOAD_TOKEN_HASH_MISMATCH" };
    return { valid: true, payload };
}
export function encryptVerificationPayload(payload: VerificationMailPayload, value?: string) { return encryptValue(payload, verificationMailPayloadSchema, value); }
export function decryptVerificationPayload(value: string, secret?: string): VerificationMailPayload { return decryptValue(value, verificationMailPayloadSchema, secret); }
export function encryptPasswordResetPayload(payload: PasswordResetMailPayload, value?: string) { return encryptValue(payload, passwordResetMailPayloadSchema, value); }
export function decryptPasswordResetPayload(value: string, secret?: string): PasswordResetMailPayload { return decryptValue(value, passwordResetMailPayloadSchema, secret); }
export function publicOrigin(env: Record<string, string | undefined> = process.env) { const url = new URL(env.MAIL_PUBLIC_ORIGIN ?? ""); if (url.username || url.password || url.search || url.hash || url.pathname !== "/")
    throw new Error("Email application origin must be an origin only."); if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)))
    throw new Error("Remote invitation links require HTTPS."); if (env.APP_ORIGIN && new URL(env.APP_ORIGIN).origin !== url.origin)
    throw new Error("Email link origin must match the application origin."); key(env.MAIL_OUTBOX_KEY); return url.origin; }
export function effectiveExpiry(hours: number, closesAt: Date | null, now = new Date()) { const expiresAt = new Date(Math.min(now.getTime() + hours * 3600000, closesAt?.getTime() ?? Infinity)); if (expiresAt <= now)
    throw new Error("Assessment is already closed."); return expiresAt; }
export function isWithinResendCooldown(lastQueuedAt: Date | null, now: Date) {
    if (!lastQueuedAt)
        return false;
    const elapsedMs = now.getTime() - lastQueuedAt.getTime();
    return elapsedMs >= 0 && elapsedMs < 60_000;
}
export function usable(inv: {
    state: string;
    expiresAt: Date;
}, now = new Date()) { return inv.state !== "REVOKED" && inv.expiresAt > now; }
export function mailFailure(error: unknown) { const e = error as {
    responseCode?: number;
    code?: string;
}; if (e?.code === "EAUTH" || e?.responseCode === 535)
    return { code: "SMTP_AUTHENTICATION_FAILED", retry: false }; if (e?.responseCode && e.responseCode >= 500)
    return { code: "SMTP_PERMANENT_REJECTION", retry: false }; return { code: e?.code === "ETIMEDOUT" ? "SMTP_TIMEOUT" : "SMTP_TEMPORARILY_UNAVAILABLE", retry: true }; }
export function smtpFailureDiagnostics(error: unknown) {
    if (typeof error !== "object" || error === null || !("responseCode" in error))
        return {};
    const responseCode = error.responseCode;
    return typeof responseCode === "number" && Number.isInteger(responseCode) && responseCode >= 100 && responseCode <= 599
        ? { smtpResponseCode: responseCode }
        : {};
}
export function retryDelay(attempt: number) { return Math.min(900000, 60000 * 2 ** Math.max(0, attempt - 1)); }
