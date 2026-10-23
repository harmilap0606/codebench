import { z } from "zod";
export const emailSchema = z.string().trim().max(254).email().transform(value => value.toLowerCase());
export const registrationSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: emailSchema,
  password: z.string().min(12).max(128),
  accountType: z.enum(["CANDIDATE", "RECRUITER"]),
  organizationName: z.string().trim().min(1).max(160).optional(),
}).strict().superRefine((value, context) => {
  if (value.accountType === "RECRUITER" && !value.organizationName) {
    context.addIssue({ code: "custom", path: ["organizationName"], message: "Provide your organization to request recruiter access." });
  }
  if (value.accountType === "CANDIDATE" && value.organizationName) {
    context.addIssue({ code: "custom", path: ["organizationName"], message: "Organization is only used for recruiter access requests." });
  }
});
export const loginSchema = z.object({ email: emailSchema, password: z.string().min(1).max(128) }).strict();
export const organizationSchema = z.object({ name: z.string().trim().min(1).max(160) }).strict();
export const membershipSchema = z.object({ organizationId: z.string().uuid(), email: emailSchema }).strict();
export const recruiterAccessReviewSchema = z.object({
  decision: z.enum(["APPROVE", "REJECT"]),
  organizationId: z.string().uuid().optional(),
}).strict().superRefine((value, context) => {
  if (value.decision === "APPROVE" && !value.organizationId) {
    context.addIssue({ code: "custom", path: ["organizationId"], message: "Choose an organization to approve access." });
  }
  if (value.decision === "REJECT" && value.organizationId) {
    context.addIssue({ code: "custom", path: ["organizationId"], message: "An organization is not needed to reject a request." });
  }
});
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
