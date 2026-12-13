import test from "node:test";
import assert from "node:assert/strict";
import { mapHrefToPreviewTab, PREVIEW_TABS, resolvePreviewTab } from "../lib/ui/preview-routes";

test("resolvePreviewTab accepts valid tab ids and falls back to candidate", () => {
  for (const tab of PREVIEW_TABS) {
    assert.equal(resolvePreviewTab(tab.id), tab.id);
  }
  assert.equal(resolvePreviewTab(null), "candidate");
  assert.equal(resolvePreviewTab(""), "candidate");
  assert.equal(resolvePreviewTab("unknown-route"), "candidate");
});

test("mapHrefToPreviewTab routes post-login paths to their preview tabs and leaves public paths alone", () => {
  assert.equal(mapHrefToPreviewTab("/"), null);
  assert.equal(mapHrefToPreviewTab("/login"), null);
  assert.equal(mapHrefToPreviewTab("/register"), null);

  assert.equal(mapHrefToPreviewTab("/dashboard"), "candidate");
  assert.equal(mapHrefToPreviewTab("/candidate"), "candidate");
  assert.equal(mapHrefToPreviewTab("/candidate/assignments/preview-2"), "assignment");
  assert.equal(mapHrefToPreviewTab("/candidate/attempts/att-1"), "exam");
  assert.equal(mapHrefToPreviewTab("/candidate/attempts/att-3"), "results");

  assert.equal(mapHrefToPreviewTab("/practice"), "practice");
  assert.equal(mapHrefToPreviewTab("/practice/workspace"), "workspace");

  assert.equal(mapHrefToPreviewTab("/recruiter"), "recruiter");
  assert.equal(mapHrefToPreviewTab("/recruiter/assessments"), "library");
  assert.equal(mapHrefToPreviewTab("/recruiter/assessments/new"), "create");
  assert.equal(mapHrefToPreviewTab("/recruiter/assessments/ver-2"), "draft");
  assert.equal(mapHrefToPreviewTab("/recruiter/assessments/ver-2/projects"), "projects");
  assert.equal(mapHrefToPreviewTab("/recruiter/project-drafts/proj-1"), "projects");
  assert.equal(mapHrefToPreviewTab("/recruiter/assessments/overview/asmt-1"), "leaderboard");
  assert.equal(mapHrefToPreviewTab("/recruiter/assessments/ver-1/leaderboard"), "leaderboard");

  assert.equal(mapHrefToPreviewTab("/admin"), "admin");
  assert.equal(mapHrefToPreviewTab("/settings"), "settings");
});
