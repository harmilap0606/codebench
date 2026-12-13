export type PreviewInvitationState = "PENDING" | "ACCEPTED" | "REVOKED";
export type PreviewDeliveryState = "QUEUED" | "SENT";

export type PreviewInvitation = {
  id: string;
  assessmentId: string;
  assessmentTitle: string;
  version: number;
  email: string;
  state: PreviewInvitationState;
  deliveryState: PreviewDeliveryState;
  attempts: number;
  expiresAt: string;
  acceptedAt: string | null;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;

export const INITIAL_PREVIEW_INVITATIONS: PreviewInvitation[] = [
  {
    id: "inv-1",
    assessmentId: "asmt-1",
    assessmentTitle: "Backend Systems Assessment",
    version: 2,
    email: "marcus.chen@systems.dev",
    state: "ACCEPTED",
    deliveryState: "SENT",
    attempts: 1,
    expiresAt: "2026-12-16T09:00:00.000Z",
    acceptedAt: "2026-12-11T14:22:00.000Z",
  },
  {
    id: "inv-2",
    assessmentId: "asmt-1",
    assessmentTitle: "Backend Systems Assessment",
    version: 2,
    email: "priya.nair@cloudscale.io",
    state: "PENDING",
    deliveryState: "SENT",
    attempts: 1,
    expiresAt: "2026-12-15T18:00:00.000Z",
    acceptedAt: null,
  },
  {
    id: "inv-3",
    assessmentId: "asmt-1",
    assessmentTitle: "Backend Systems Assessment",
    version: 2,
    email: "devon.brooks@infra.org",
    state: "PENDING",
    deliveryState: "QUEUED",
    attempts: 1,
    expiresAt: "2026-12-15T18:00:00.000Z",
    acceptedAt: null,
  },
];

export function parseInvitationEmails(raw: string): {
  valid: string[];
  invalid: string[];
} {
  const tokens = raw
    .split(/[\s,;]+/)
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);

  const seen = new Set<string>();
  const valid: string[] = [];
  const invalid: string[] = [];

  for (const token of tokens) {
    if (seen.has(token)) continue;
    seen.add(token);
    if (EMAIL_RE.test(token)) {
      valid.push(token);
    } else {
      invalid.push(token);
    }
  }

  return { valid, invalid };
}

export function queuePreviewInvitations({
  existingRows,
  rawEmails,
  expiresInHours,
  assessmentId,
  assessmentTitle,
  version,
  nowMs = Date.now(),
}: {
  existingRows: PreviewInvitation[];
  rawEmails: string;
  expiresInHours: number;
  assessmentId: string;
  assessmentTitle: string;
  version: number;
  nowMs?: number;
}): {
  ok: boolean;
  error?: string;
  message?: string;
  createdCount: number;
  existingCount: number;
  nextRows: PreviewInvitation[];
} {
  const { valid, invalid } = parseInvitationEmails(rawEmails);

  if (valid.length === 0 && invalid.length === 0) {
    return {
      ok: false,
      error: "Enter at least one candidate email address.",
      createdCount: 0,
      existingCount: 0,
      nextRows: existingRows,
    };
  }

  if (invalid.length > 0) {
    return {
      ok: false,
      error: `Invalid email address${invalid.length === 1 ? "" : "es"}: ${invalid.slice(0, 3).join(", ")}${invalid.length > 3 ? "…" : ""}.`,
      createdCount: 0,
      existingCount: 0,
      nextRows: existingRows,
    };
  }

  if (valid.length > 20) {
    return {
      ok: false,
      error: "You can queue at most 20 candidate emails at once.",
      createdCount: 0,
      existingCount: 0,
      nextRows: existingRows,
    };
  }

  const clampedHours = Math.min(168, Math.max(1, Math.round(expiresInHours || 72)));
  const expiresAt = new Date(nowMs + clampedHours * 60 * 60 * 1000).toISOString();

  const existingForVersion = new Set(
    existingRows
      .filter((row) => row.assessmentId === assessmentId && row.version === version)
      .map((row) => row.email.toLowerCase()),
  );

  const created: PreviewInvitation[] = [];
  let existingCount = 0;

  for (const email of valid) {
    if (existingForVersion.has(email)) {
      existingCount += 1;
      continue;
    }
    created.push({
      id: `inv-${nowMs}-${created.length + 1}`,
      assessmentId,
      assessmentTitle,
      version,
      email,
      state: "PENDING",
      deliveryState: "QUEUED",
      attempts: 1,
      expiresAt,
      acceptedAt: null,
    });
  }

  const message =
    created.length === 0 && existingCount > 0
      ? `No new email was queued: ${existingCount} invitation(s) already existed. Use "Resend new link" to issue a fresh link.`
      : existingCount > 0
        ? `${created.length} invitation(s) queued; ${existingCount} already existed and were not resent.`
        : `${created.length} invitation(s) queued for ${assessmentTitle} (v${version}).`;

  return {
    ok: true,
    message,
    createdCount: created.length,
    existingCount,
    nextRows: [...created, ...existingRows],
  };
}

export function resendPreviewInvitation(
  rows: PreviewInvitation[],
  id: string,
  expiresInHours = 72,
  nowMs = Date.now(),
): PreviewInvitation[] {
  const clampedHours = Math.min(168, Math.max(1, Math.round(expiresInHours || 72)));
  const expiresAt = new Date(nowMs + clampedHours * 60 * 60 * 1000).toISOString();
  return rows.map((row) =>
    row.id === id && row.state !== "ACCEPTED"
      ? {
          ...row,
          state: "PENDING",
          deliveryState: "QUEUED",
          attempts: row.attempts + 1,
          expiresAt,
        }
      : row,
  );
}

export function revokePreviewInvitation(
  rows: PreviewInvitation[],
  id: string,
): PreviewInvitation[] {
  return rows.map((row) =>
    row.id === id ? { ...row, state: "REVOKED" } : row,
  );
}
