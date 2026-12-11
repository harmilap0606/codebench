import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { checkConnectionUrl, checkIdentity, checkFoundationTables, foundationTables, migrationName, migrationNames } from "../scripts/db-safety.mjs";

test("migration configuration rejects administrator and runtime identities", () => {
  for (const user of ["postgres", "recruitlab_app"]) {
    assert.throws(() => checkConnectionUrl(`postgresql://${user}:test@localhost/recruitlab`, "recruitlab_migrator", "recruitlab"));
  }
});
test("runtime configuration rejects shadow database", () => {
  assert.throws(() => checkConnectionUrl("postgresql://recruitlab_app:test@localhost/recruitlab_shadow", "recruitlab_app", "recruitlab"));
});
test("connection parsing accepts encoded password and does not disclose invalid URL", () => {
  const url = checkConnectionUrl("postgresql://recruitlab_app:p%40ss@localhost/recruitlab?schema=public", "recruitlab_app", "recruitlab");
  assert.equal(url.hostname, "localhost");
  assert.throws(() => checkConnectionUrl("secret-private-value", "recruitlab_app", "recruitlab"), error => !String(error).includes("secret-private-value"));
});
test("identity check rejects overprivileged accounts", () => {
  const row = { username: "recruitlab_app", database: "recruitlab", isSuperuser: false, canCreateDb: false, canCreateRole: false };
  assert.doesNotThrow(() => checkIdentity(row, "recruitlab_app", "recruitlab"));
  assert.throws(() => checkIdentity({ ...row, canCreateRole: true }, "recruitlab_app", "recruitlab"));
});
test("foundation preflight never resets unrelated or unmanaged data", () => {
  assert.doesNotThrow(() => checkFoundationTables([]));
  assert.doesNotThrow(() => checkFoundationTables(["_prisma_migrations", "User"]));
  assert.throws(() => checkFoundationTables(["Customer"]));
  assert.throws(() => checkFoundationTables(["User"]));
});
test("migration inventory matches checked-in migration directories", () => {
  const directories = readdirSync("prisma/migrations", { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
    .sort();
  assert.deepEqual([...migrationNames].sort(), directories);
});
test("identity migration is additive, with safe defaults and relational integrity", () => {
  const sql = readFileSync(`prisma/migrations/${migrationName}/migration.sql`, "utf8");
  assert.doesNotMatch(sql, /\b(DROP|TRUNCATE|DELETE\s+FROM)\b/i);
  for (const name of ["User", "AuthSession", "Organization", "Membership", "AuditLog"]) assert.ok(sql.includes(`CREATE TABLE "${name}"`));
  assert.match(sql, /DEFAULT 'CANDIDATE'/);
  assert.match(sql, /FOREIGN KEY/);
  assert.match(sql, /User_email_normalized/);
  assert.match(sql, /AuthSession_expiry_after_creation/);
});
test("standalone email verification migration is additive and protects bearer tokens", () => {
  const name = "20261019000100_standalone_email_verification";
  const sql = readFileSync(`prisma/migrations/${name}/migration.sql`, "utf8");
  assert.ok(migrationNames.includes(name));
  assert.ok(foundationTables.includes("EmailVerification"));
  assert.ok(foundationTables.includes("EmailVerificationOutbox"));
  assert.doesNotMatch(sql, /\b(DROP|TRUNCATE|DELETE\s+FROM)\b/i);
  assert.match(sql, /CREATE TABLE "EmailVerification"/);
  assert.match(sql, /CREATE TABLE "EmailVerificationOutbox"/);
  assert.match(sql, /"tokenHash" CHAR\(64\) NOT NULL/);
  assert.match(sql, /"consumedAt" TIMESTAMPTZ\(3\)/);
  assert.match(sql, /FOREIGN KEY \("verificationId"\).*ON DELETE CASCADE/);
  assert.match(sql, /email_verification_attempts_bounded/);
});
test("recruiter access migration matches the deployed table and is allowlisted", () => {
  const name = "20261023000100_recruiter_access_requests";
  const sql = readFileSync(`prisma/migrations/${name}/migration.sql`, "utf8");
  assert.ok(migrationNames.includes(name));
  assert.ok(foundationTables.includes("RecruiterAccessRequest"));
  assert.doesNotMatch(sql, /\b(DROP|TRUNCATE|DELETE\s+FROM)\b/i);
  assert.match(sql, /CREATE TYPE "RecruiterAccessRequestStatus"/);
  assert.match(sql, /CREATE TABLE "RecruiterAccessRequest"/);
  assert.match(sql, /FOREIGN KEY \("userId"\).*ON DELETE CASCADE/);
  assert.match(sql, /FOREIGN KEY \("reviewedById"\).*ON DELETE SET NULL/);
});
test("leaderboard migration is additive and its tables are preflight-allowlisted", () => {
  const name = "20261103000100_leaderboard_foundation";
  const sql = readFileSync(`prisma/migrations/${name}/migration.sql`, "utf8");
  assert.ok(migrationNames.includes(name));
  for (const table of ["ScoringRubric", "LeaderboardEntry", "EvaluationOverride"])
    assert.ok(foundationTables.includes(table));
  assert.doesNotMatch(sql, /\b(DROP|TRUNCATE|DELETE\s+FROM)\b/i);
  for (const table of ["ScoringRubric", "LeaderboardEntry", "EvaluationOverride"])
    assert.match(sql, new RegExp(`CREATE TABLE "${table}"`));
  assert.match(sql, /LeaderboardEntry_attemptId_key/);
  assert.match(sql, /FOREIGN KEY \("actorId"\)[\s\S]*?ON DELETE RESTRICT/);
});
test("function-coding migration preserves all existing questions as complete programs", () => {
  const name = "20261103000200_function_based_coding";
  const sql = readFileSync(`prisma/migrations/${name}/migration.sql`, "utf8");
  assert.ok(migrationNames.includes(name));
  assert.doesNotMatch(sql, /\b(DROP|TRUNCATE|DELETE\s+FROM)\b/i);
  assert.match(sql, /CREATE TYPE "CodingExecutionMode" AS ENUM \('SCRIPT', 'FUNCTION'\)/);
  assert.match(sql, /"executionMode" "CodingExecutionMode" NOT NULL DEFAULT 'SCRIPT'/);
  assert.match(sql, /"testHarnessCode" TEXT NOT NULL DEFAULT ''/);
  assert.match(sql, /QuestionLanguage_function_harness/);
});
test("static code metrics migration stores bounded, hash-bound advisory evidence", () => {
  const name = "20261116000100_static_code_metrics";
  const sql = readFileSync(`prisma/migrations/${name}/migration.sql`, "utf8");
  assert.ok(migrationNames.includes(name));
  assert.ok(foundationTables.includes("CodeEvaluation"));
  assert.doesNotMatch(sql, /\b(DROP|TRUNCATE|DELETE\s+FROM)\b/i);
  assert.match(sql, /CREATE TYPE "CodeEvaluationState"/);
  assert.match(sql, /CREATE TABLE "CodeEvaluation"/);
  assert.match(sql, /CodeEvaluation_source_digest_hex/);
  assert.match(sql, /CodeEvaluation_attempts_bounded/);
  assert.match(sql, /FOREIGN KEY \("gradeQuestionId"\)[\s\S]*ON DELETE RESTRICT/);
});
test("multilingual assessment migration only adds Judge0-backed language and SQL modes", () => {
  const name = "20261117000100_multilingual_assessments";
  const sql = readFileSync(`prisma/migrations/${name}/migration.sql`, "utf8");
  assert.ok(migrationNames.includes(name));
  assert.doesNotMatch(sql, /\b(DROP|TRUNCATE|DELETE\s+FROM)\b/i);
  for (const language of ["typescript", "c", "cpp", "csharp", "java", "go", "rust", "kotlin", "php", "swift", "sql"])
    assert.match(sql, new RegExp(`ADD VALUE IF NOT EXISTS '${language}'`));
  assert.match(sql, /ALTER TYPE "CodingExecutionMode" ADD VALUE IF NOT EXISTS 'SQL'/);
});
test("project assessment migration adds immutable submissions and private grading records", () => {
  const name = "20261203000200_project_assessment_runtime";
  const sql = readFileSync(`prisma/migrations/${name}/migration.sql`, "utf8");
  assert.ok(migrationNames.includes(name));
  for (const table of ["ProjectAssessmentItem", "ProjectSubmission", "ProjectSubmissionFile", "ProjectAttemptAnswer", "ProjectGradeResult"])
    assert.ok(foundationTables.includes(table));
  assert.doesNotMatch(sql, /\b(DROP|TRUNCATE|DELETE\s+FROM)\b/i);
  for (const table of ["ProjectAssessmentItem", "ProjectSubmission", "ProjectSubmissionFile", "ProjectAttemptAnswer", "ProjectGradeResult"])
    assert.match(sql, new RegExp(`CREATE TABLE "${table}"`));
  assert.match(sql, /ProjectAttemptAnswer_submissionId_fkey/);
  assert.match(sql, /ProjectSubmission_attemptId_projectItemId_revision_key/);
  assert.match(sql, /ProjectGradeResult_earnedMarks_check/);
});
test("project reference validation migration is additive and inventoried", () => {
  const name = "20261203000400_project_reference_validation";
  const sql = readFileSync(`prisma/migrations/${name}/migration.sql`, "utf8");
  assert.ok(migrationNames.includes(name));
  assert.ok(foundationTables.includes("ProjectValidationCase"));
  assert.doesNotMatch(sql, /\b(DROP|TRUNCATE|DELETE\s+FROM)\b/i);
  assert.match(sql, /CREATE TYPE "ProjectValidationState"/);
  assert.match(sql, /CREATE TABLE "ProjectValidationCase"/);
  assert.match(sql, /ProjectValidationCase_validationId_projectItemId_key/);
  assert.match(sql, /ProjectValidationCase_projectItemId_fkey/);
});
test("project-only assessment migration allows zero MCQ and coding targets", () => {
  const name = "20261206000100_project_only_assessment_counts";
  const sql = readFileSync(`prisma/migrations/${name}/migration.sql`, "utf8");
  assert.ok(migrationNames.includes(name));
  assert.equal((sql.match(/ALTER TABLE "AssessmentVersion" DROP CONSTRAINT "AssessmentVersion_valid_counts";/g) ?? []).length, 1);
  assert.match(sql, /"desiredMcqCount" \+ "desiredCodingCount" BETWEEN 0 AND 20/);
  assert.match(sql, /"targetMarks" > 0/);
});

test("final grading guard includes completed project marks in the final score", () => {
  const name = "20261208000100_project_grade_job_totals";
  const sql = readFileSync(`prisma/migrations/${name}/migration.sql`, "utf8");
  assert.ok(migrationNames.includes(name));
  assert.match(sql, /"ProjectGradeResult" WHERE "jobId"=NEW\.id/);
  assert.match(sql, /"ProjectGradeResult" WHERE "jobId"=NEW\.id AND \("state"<>'COMPLETED' OR "earnedMarks" IS NULL\)/);
  assert.match(sql, /sum\("earnedMarks"\) FROM "ProjectGradeResult" WHERE "jobId"=NEW\.id/);
  assert.match(sql, /COALESCE\(\(SELECT sum\("earnedMarks"\) FROM "GradeQuestion" WHERE "jobId"=NEW\.id\),0\)/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION guard_grading_job_fn/);
  assert.doesNotMatch(sql, /\b(DROP|TRUNCATE|DELETE\s+FROM)\b/i);
});

test("endpoint-only grading retry preserves the rest of the execution profile", () => {
  const name = "20261211000100_reconcile_endpoint_only_grade_retry";
  const sql = readFileSync(`prisma/migrations/${name}/migration.sql`, "utf8");
  assert.ok(migrationNames.includes(name));
  assert.match(sql, /OLD\.state='UNAVAILABLE'/);
  assert.match(sql, /NEW\.state='QUEUED'/);
  assert.match(sql, /OLD\."executionProfile"->>'endpoint' IS DISTINCT FROM NEW\."executionProfile"->>'endpoint'/);
  assert.match(sql, /\(OLD\."executionProfile" - 'endpoint'\) IS NOT DISTINCT FROM \(NEW\."executionProfile" - 'endpoint'\)/);
  assert.doesNotMatch(sql, /\b(DROP|TRUNCATE|DELETE\s+FROM)\b/i);
});

test("proctoring migration is additive and inventories both evidence tables", () => {
  const name = "20261206000200_proctoring";
  const sql = readFileSync(`prisma/migrations/${name}/migration.sql`, "utf8");
  assert.ok(migrationNames.includes(name));
  for (const table of ["ProctorEvent", "ProctorSnapshot"]) assert.ok(foundationTables.includes(table));
  assert.doesNotMatch(sql, /\b(DROP|TRUNCATE|DELETE\s+FROM)\b/i);
  assert.match(sql, /"proctoringConsentAt" TIMESTAMPTZ\(3\)/);
  assert.match(sql, /"proctoringCameraOptOut" BOOLEAN NOT NULL DEFAULT false/);
  assert.match(sql, /octet_length\("data"\) BETWEEN 100 AND 61440/);
  assert.match(sql, /ProctorSnapshot_attemptId_sequence_key/);
});