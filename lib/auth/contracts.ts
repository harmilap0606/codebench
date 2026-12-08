import { z } from "zod";
export const emailSchema = z.string().trim().max(254).email().transform(value => value.toLowerCase());
export const registrationSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: emailSchema,
  password: z.string().min(12).max(128),
}).strict();
export const loginSchema = z.object({ email: emailSchema, password: z.string().min(1).max(128) }).strict();
export const passwordResetRequestSchema = z.object({ email: emailSchema }).strict();
export const passwordResetConfirmSchema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  newPassword: z.string().min(12).max(128),
}).strict();
export const profileNameSchema = z.object({ name: z.string().trim().min(1).max(120) }).strict();
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(12).max(128),
}).strict().refine(value => value.currentPassword !== value.newPassword, {
  message: "Choose a new password that differs from your current password.",
  path: ["newPassword"],
});
export const organizationSchema = z.object({ name: z.string().trim().min(1).max(160) }).strict();
export const membershipSchema = z.object({ organizationId: z.string().uuid(), email: emailSchema }).strict();
export type PublicUser = {
  id: string; name: string; email: string; platformRole: "CANDIDATE" | "ADMIN";
  emailVerified: boolean;
  memberships: { id: string; organizationId: string; organizationName: string }[];
};
export function dashboardPath(user: Pick<PublicUser, "platformRole" | "memberships">) {
  return user.platformRole === "ADMIN" ? "/admin" : user.memberships.length ? "/recruiter" : "/candidate";
}
export function sessionIsValid(session: { expiresAt: Date; revokedAt: Date | null; sessionVersion: number; user: { status: string; sessionVersion: number } }, now = new Date()) {
  return session.revokedAt === null && session.expiresAt > now && session.user.status === "ACTIVE" && session.sessionVersion === session.user.sessionVersion;
}
