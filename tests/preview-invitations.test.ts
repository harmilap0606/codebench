import test from "node:test";
import assert from "node:assert/strict";
import {
  INITIAL_PREVIEW_INVITATIONS,
  parseInvitationEmails,
  queuePreviewInvitations,
  resendPreviewInvitation,
  revokePreviewInvitation,
} from "../lib/invitations/preview-invitations";

test("parseInvitationEmails splits commas, whitespace, and semicolons and deduplicates", () => {
  const parsed = parseInvitationEmails(
    "Alice@Example.com, bob@example.com;\nalice@example.com  not-an-email",
  );
  assert.deepEqual(parsed.valid, ["alice@example.com", "bob@example.com"]);
  assert.deepEqual(parsed.invalid, ["not-an-email"]);
});

test("queuePreviewInvitations queues new addresses and skips existing ones for the same version", () => {
  const result = queuePreviewInvitations({
    existingRows: INITIAL_PREVIEW_INVITATIONS,
    rawEmails: "priya.nair@cloudscale.io, new.hire@acme.dev",
    expiresInHours: 48,
    assessmentId: "asmt-1",
    assessmentTitle: "Backend Systems Assessment",
    version: 2,
    nowMs: 1_700_000_000_000,
  });

  assert.equal(result.ok, true);
  assert.equal(result.createdCount, 1);
  assert.equal(result.existingCount, 1);
  assert.equal(result.nextRows[0].email, "new.hire@acme.dev");
  assert.equal(result.nextRows[0].state, "PENDING");
  assert.equal(result.nextRows[0].deliveryState, "QUEUED");
});

test("queuePreviewInvitations rejects invalid email input and > 20 batch size", () => {
  const invalidRes = queuePreviewInvitations({
    existingRows: [],
    rawEmails: "bad-address",
    expiresInHours: 72,
    assessmentId: "asmt-1",
    assessmentTitle: "Backend Systems Assessment",
    version: 2,
  });
  assert.equal(invalidRes.ok, false);
  assert.match(invalidRes.error ?? "", /Invalid email/);

  const tooMany = Array.from({ length: 21 }, (_, idx) => `c${idx}@example.com`).join(", ");
  const batchRes = queuePreviewInvitations({
    existingRows: [],
    rawEmails: tooMany,
    expiresInHours: 72,
    assessmentId: "asmt-1",
    assessmentTitle: "Backend Systems Assessment",
    version: 2,
  });
  assert.equal(batchRes.ok, false);
  assert.match(batchRes.error ?? "", /at most 20/);
});

test("resend and revoke update invitation state and send attempt counters", () => {
  const resent = resendPreviewInvitation(INITIAL_PREVIEW_INVITATIONS, "inv-2", 72, 1_700_000_000_000);
  const updated = resent.find((r) => r.id === "inv-2");
  assert.equal(updated?.attempts, 2);
  assert.equal(updated?.deliveryState, "QUEUED");
  assert.equal(updated?.state, "PENDING");

  const revoked = revokePreviewInvitation(resent, "inv-2");
  assert.equal(revoked.find((r) => r.id === "inv-2")?.state, "REVOKED");
});
