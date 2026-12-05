import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { parseGraderFile, validateRunnerRequest } from "../src/spec.mjs";

const hash = (value) => createHash("sha256").update(value, "utf8").digest("hex");
function digest(files) {
  return hash(JSON.stringify([...files].sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0).map((file) => [file.path, file.content])));
}
function request() {
  const candidateFiles = [{ path: "src/cleaning.py", content: "def clean(rows): return rows\n", sha256: hash("def clean(rows): return rows\n") }];
  const graderContent = JSON.stringify({ schemaVersion: 1, adapter: "python-function", entry: "src.cleaning:clean", cases: [{ name: "case one", args: [[1]], expected: [1] }] });
  const privateGraderFiles = [{ id: "e3592119-04bb-40fd-97a0-0870c106fa0b", path: "grader/cases.json", content: graderContent, sha256: hash(graderContent) }];
  return { schemaVersion: 1, requestId: "c0b6bf13-c41c-426d-b954-95021b7a1403", purpose: "GRADE", runtimeProfileId: "python312-package-v1", imageDigest: `sha256:${"a".repeat(64)}`, submissionDigest: digest(candidateFiles), privateTestDigest: digest(privateGraderFiles), candidateFiles, privateGraderFiles };
}
const profiles = { "python312-package-v1": { adapter: "python-function", imageDigest: `sha256:${"a".repeat(64)}` } };

test("accepts fixed-format grader cases and validates candidate/private digests", () => {
  const input = request();
  const parsed = validateRunnerRequest(input, profiles);
  assert.equal(parsed.parsedGraders[0].spec.cases.length, 1);
  assert.equal(parsed.candidateFiles[0].path, "src/cleaning.py");
});

test("rejects executable grader files and wrong adapters", () => {
  assert.throws(() => parseGraderFile({ content: "import os; os.system('whoami')" }, "python-function"), { message: "PRIVATE_GRADER_FORMAT_INVALID" });
  assert.throws(() => parseGraderFile({ content: JSON.stringify({ schemaVersion: 1, adapter: "node-function", entry: "main.js#run", cases: [{ name: "x", args: [], expected: 1 }] }) }, "python-function"), { message: "PRIVATE_GRADER_FORMAT_INVALID" });
});

test("rejects unsafe paths, unpinned images and modified file content", () => {
  const unsafe = request(); unsafe.candidateFiles[0].path = "../escape.py";
  assert.throws(() => validateRunnerRequest(unsafe, profiles), { message: "INVALID_REQUEST" });
  const unpinned = request(); unpinned.imageDigest = "latest";
  assert.throws(() => validateRunnerRequest(unpinned, profiles), { message: "RUNTIME_PROFILE_NOT_APPROVED" });
  const corrupt = request(); corrupt.candidateFiles[0].content += "# changed";
  assert.throws(() => validateRunnerRequest(corrupt, profiles), { message: "DIGEST_MISMATCH" });
});
