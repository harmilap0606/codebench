import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { answerRequest, sameAnswer, MAX_PROJECT_REVISIONS } from "../lib/attempts/core";
import { candidatePreview, type DraftDTO } from "../lib/authoring/types";
import { replaceProjectFilesSchema } from "../lib/project-assessments/contracts";
import { normalizeProjectPath } from "../lib/project-assessments/path-policy";
import { projectRunRequestSchema } from "../lib/project-assessments/runner-contract";
import { referenceProjectFiles } from "../lib/project-assessments/reference";

test("project answer payloads are bounded, strict file snapshots", () => {
  const answer = { kind: "PROJECT", revision: 0, files: [{ path: "src/App.jsx", content: "export default 1;" }] };
  assert.equal(answerRequest.safeParse(answer).success, true);
  assert.equal(answerRequest.safeParse({ ...answer, role: "PRIVATE_GRADER" }).success, false);
  assert.equal(answerRequest.safeParse({ ...answer, files: [...answer.files, ...answer.files] }).success, false);
  assert.equal(answerRequest.safeParse({ ...answer, files: [{ path: "../secret", content: "x" }] }).success, true);
  assert.throws(() => normalizeProjectPath("../secret"));
  assert.throws(() => normalizeProjectPath(".env.local"));
  assert.equal(MAX_PROJECT_REVISIONS, 100);
});

test("candidate preview exposes candidate and visible files but filters private grader roles", () => {
  const preview = candidatePreview({
    id: "version", assessmentId: "assessment", organizationId: "org", organizationName: "Org", ownerId: "user",
    version: 1, revision: 2, state: "DRAFT", updatedAt: "2026-12-03T00:00:00.000Z",
    settings: {} as DraftDTO["settings"], totalMarks: "10.00", items: [],
    projectItems: [{ id: "project-item", position: 1, marks: "10.00", project: {
      id: "project", title: "Catalog task", statement: "Implement the feature", difficulty: "INTERMEDIATE",
      durationMinutes: 45, revision: 2, contentHash: "a".repeat(64), runtimeProfileId: "node20-express5-v1",
      files: [
        { path: "README.md", role: "CANDIDATE", content: "Task", editable: false },
        { path: "tests/visible.test.js", role: "VISIBLE_TEST", content: "public", editable: false },
        { path: "grader/private.test.js", role: "PRIVATE_GRADER", content: "secret", editable: false },
        { path: "reference/App.jsx", role: "REFERENCE", content: "solution", editable: false },
        { path: "runtime/run", role: "RUNTIME", content: "script", editable: false },
      ],
    } }],
  });
  assert.deepEqual(preview.questions.map(question => question.kind), ["PROJECT"]);
  const files = "files" in preview.questions[0] ? preview.questions[0].files : [];
  assert.deepEqual(files.map(file => file.path), ["README.md", "tests/visible.test.js"]);
  assert.equal(JSON.stringify(preview).includes("secret"), false);
  assert.equal(JSON.stringify(preview).includes("solution"), false);
  assert.equal(JSON.stringify(preview).includes("script"), false);
});

test("project submission idempotency compares path and content", () => {
  const current = { optionId: null, codeSubmission: null, projectSubmission: { files: [{ path: "src/App.jsx", content: "v1" }] } };
  assert.equal(sameAnswer(current, { kind: "PROJECT", revision: 1, files: [{ path: "src/App.jsx", content: "v1" }] }), true);
  assert.equal(sameAnswer(current, { kind: "PROJECT", revision: 1, files: [{ path: "src/App.jsx", content: "v2" }] }), false);
});

test("candidate attempt query selects only candidate and visible project roles", () => {
  const source = readFileSync("lib/server/attempts.ts", "utf8");
  assert.match(source, /role:\s*\{\s*in:\s*\[['"]CANDIDATE['"],\s*['"]VISIBLE_TEST['"]\]/);
  const projectSelection = source.split("tx.projectAssessmentItem.findMany")[1]?.split("tx.attemptAnswer.findMany")[0] ?? "";
  assert.ok(projectSelection.includes("CANDIDATE"));
  assert.ok(projectSelection.includes("VISIBLE_TEST"));
  assert.equal(projectSelection.includes("PRIVATE_GRADER"), false);
  assert.equal(projectSelection.includes("REFERENCE"), false);
  assert.equal(projectSelection.includes("RUNTIME"), false);
});

test("project authoring rejects duplicate and reserved paths", () => {
  const base = { revision: 1, files: [{ path: "src/App.jsx", role: "CANDIDATE", content: "code", editable: true }] };
  assert.equal(replaceProjectFilesSchema.safeParse(base).success, true);
  assert.equal(replaceProjectFilesSchema.safeParse({ ...base, files: [...base.files, ...base.files] }).success, false);
  assert.equal(replaceProjectFilesSchema.safeParse({ ...base, files: [{ ...base.files[0], path: "node_modules/pkg.js" }] }).success, false);
});

test("saving project details bumps the parent assessment revision", () => {
  const source = readFileSync("lib/server/project-assessments/drafts.ts", "utf8");
  const updateProjectDraft = source
    .split("export async function updateProjectDraft(")[1]
    ?.split("export async function replaceProjectDraftFiles(")[0] ?? "";
  assert.match(updateProjectDraft, /bumpProjectAssessmentRevision\(tx,\s*current\.assessmentVersionId\)/);
});

test("runner keeps candidate and private grader paths in independent bundles", () => {
  const file = (path: string, content: string) => ({
    path,
    content,
    sha256: "a".repeat(64),
  });
  const request = {
    schemaVersion: 1,
    requestId: "00000000-0000-4000-8000-000000000001",
    purpose: "GRADE",
    runtimeProfileId: "python312-package-v1",
    imageDigest: `sha256:${"b".repeat(64)}`,
    submissionDigest: "c".repeat(64),
    privateTestDigest: "d".repeat(64),
    candidateFiles: [file("package.json", "candidate")],
    privateGraderFiles: [{ ...file("package.json", "private"), id: "00000000-0000-4000-8000-000000000002" }],
  };
  assert.equal(projectRunRequestSchema.safeParse(request).success, true);
  assert.equal(projectRunRequestSchema.safeParse({
    ...request,
    candidateFiles: [...request.candidateFiles, file("package.json", "duplicate")],
  }).success, false);
  assert.equal(projectRunRequestSchema.safeParse({
    ...request,
    privateGraderFiles: [...request.privateGraderFiles, { ...file("other.js", "duplicate id"), id: request.privateGraderFiles[0].id }],
  }).success, false);
});

test("reference tree overlays trusted solutions onto the complete candidate scaffold", () => {
  const files = [
    { path: "package.json", role: "CANDIDATE" as const, content: "{}", editable: false },
    { path: "src/App.jsx", role: "CANDIDATE" as const, content: "starter", editable: true },
    { path: "reference/App.jsx", role: "REFERENCE" as const, content: "solution", editable: false },
  ];
  assert.deepEqual(referenceProjectFiles(files), [
    { path: "package.json", content: "{}" },
    { path: "src/App.jsx", content: "solution" },
  ]);
  assert.throws(() => referenceProjectFiles([
    ...files,
    { path: "test/App.jsx", role: "CANDIDATE" as const, content: "", editable: true },
  ]));
});
