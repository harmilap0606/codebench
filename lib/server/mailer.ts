import "server-only";
import nodemailer from "nodemailer";
import { z } from "zod";
import type { MailPayload, VerificationMailPayload } from "../invitations/core";
export function gmailTransport(env: Record<string, string | undefined> = process.env) {
    const user = z.string().email().parse(env.SMTP_USER), pass = env.SMTP_APP_PASSWORD?.replace(/\s/g, "");
    if (!pass || pass.length !== 16)
        throw new Error("Gmail App Password missing or invalid.");
    return { user, transport: nodemailer.createTransport({ host: "smtp.gmail.com", port: 587, secure: false, requireTLS: true, auth: { user, pass }, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 20000, tls: { minVersion: "TLSv1.2" }, pool: false, disableFileAccess: true, disableUrlAccess: true }) };
}
export function invitationMessage(payload: MailPayload, from: string, id: string) { return { from: { name: "CodeBench", address: from }, to: payload.to, messageId: `<codebench-invitation-${id}@${from.split("@")[1]}>`, subject: "CodeBench assessment invitation", text: [`You have been invited to ${payload.title}.`, `Organization: ${payload.organization}`, "", `Open your invitation: ${payload.link}`, "", `Sign in or register using ${payload.to}, then review and accept the invitation.`, `Invitation expires at ${payload.expiresAt} (UTC).`, "Opening this link does not start a test. Never share your invitation link.", "If you were not expecting this invitation, you may ignore it."].join("\n"), disableFileAccess: true, disableUrlAccess: true }; }
export function verificationMessage(payload: VerificationMailPayload, from: string, id: string) { return { from: { name: "CodeBench", address: from }, to: payload.to, messageId: `<codebench-verification-${id}@${from.split("@")[1]}>`, subject: "Verify your CodeBench email", text: [`Hello ${payload.name},`, "", "Confirm your email address to finish setting up your CodeBench account:", payload.link, "", `This link expires at ${payload.expiresAt} (UTC) and can only be used once.`, "If you did not create a CodeBench account, you can ignore this email."].join("\n"), disableFileAccess: true, disableUrlAccess: true }; }
