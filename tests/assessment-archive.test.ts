import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("assessment deletion is authenticated, scoped, audited archival", async () => {
  const route = await readFile("app/api/assessments/[id]/route.ts", "utf8");
  assert.match(route, /mutationGuard\(request\)/);
  assert.match(route, /requireApiUser\(request\)/);
  assert.match(route, /uuidPattern\.test\(id\)/);
  assert.match(route, /archiveAssessment\(user, id\)/);

  const service = await readFile("lib/server/authoring.ts", "utf8");
  const archive = service.slice(service.indexOf("export async function archiveAssessment"), service.indexOf("export async function createAssessment"));
  assert.match(archive, /assertScope\(tx, user\.id, assessment\.organizationId, assessment\.ownerId\)/);
  assert.match(archive, /where: \{ id, archivedAt: null \}/);
  assert.match(archive, /data: \{ archivedAt, updatedAt: archivedAt \}/);
  assert.match(archive, /action: "ASSESSMENT_ARCHIVED"/);
  assert.doesNotMatch(archive, /\.delete\(/);

  const candidateAccess = await readFile("lib/server/invitations.ts", "utf8");
  assert.match(candidateAccess, /assessment: \{ archivedAt: null/);
});
