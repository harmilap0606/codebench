import { PrismaClient } from "@prisma/client";
import { checkConnectionUrl, checkIdentity, foundationTables, identityQuery, safeErrorCode } from "./db-safety.mjs";
let client;
let stage = "runtime configuration";
let runtimeUrl;
try {
  runtimeUrl = checkConnectionUrl(process.env.DATABASE_URL, "recruitlab_app", "recruitlab");
  client = new PrismaClient();
  stage = "runtime authentication";
  const [identity] = await client.$queryRawUnsafe(identityQuery);
  checkIdentity(identity, "recruitlab_app", "recruitlab");
  stage = "foundation table verification";
  stage = "runtime table listing";
  const rows = await client.$queryRawUnsafe("SELECT tablename FROM pg_tables WHERE schemaname = 'public'");
  stage = "runtime foundation table verification";
  const names = rows.map(row => row.tablename);
  for (const name of foundationTables) if (!names.includes(name)) throw new Error("Foundation tables are missing; apply the migration first.");
  stage = "runtime privilege verification";
  const [privileges] = await client.$queryRawUnsafe(`SELECT
    has_schema_privilege(current_user, 'public', 'CREATE') AS "canCreate",
    has_table_privilege(current_user, 'public."_prisma_migrations"', 'UPDATE') AS "canEditMigrations",
    has_table_privilege(current_user, 'public."AuditLog"', 'UPDATE') AS "canEditAudit",
    has_table_privilege(current_user, 'public."AuditLog"', 'DELETE') AS "canDeleteAudit"`);
  if (Object.values(privileges).some(Boolean)) throw new Error("Runtime privileges are too broad; request a permission review.");
  const modelReads = [
    ["User", () => client.user.count()],
    ["AuthSession", () => client.authSession.count()],
    ["Organization", () => client.organization.count()],
    ["Membership", () => client.membership.count()],
    ["AuditLog", () => client.auditLog.count()],
    ["AuthRateLimit", () => client.authRateLimit.count()],
    ["Assessment", () => client.assessment.count()],
    ["AssessmentVersion", () => client.assessmentVersion.count()],
    ["QuestionVersion", () => client.questionVersion.count()],
    ["AssessmentValidation", () => client.assessmentValidation.count()],
    ["ValidationCase", () => client.validationCase.count()],
    ["Invitation", () => client.invitation.count()],
    ["EmailOutbox", () => client.emailOutbox.count()],
    ["EmailVerification", () => client.emailVerification.count()],
    ["EmailVerificationOutbox", () => client.emailVerificationOutbox.count()],
    ["Attempt", () => client.attempt.count()],
    ["AttemptAnswer", () => client.attemptAnswer.count()],
    ["CodeSubmission", () => client.codeSubmission.count()],
    ["GradeJob", () => client.gradeJob.count()],
    ["GradeQuestion", () => client.gradeQuestion.count()],
    ["GradeCase", () => client.gradeCase.count()],
    ["AiGenerationJob", () => client.aiGenerationJob.count()],
    ["AiGeneratedItem", () => client.aiGeneratedItem.count()],
    ["AiProposal", () => client.aiProposal.count()],
    ["AiUsage", () => client.aiUsage.count()],
    ["ProjectDraft", () => client.projectDraft.count()],
    ["ProjectDraftFile", () => client.projectDraftFile.count()],
    ["ProjectGenerationJob", () => client.projectGenerationJob.count()],
    ["ProjectAssessmentItem", () => client.projectAssessmentItem.count()],
    ["ProjectSubmission", () => client.projectSubmission.count()],
    ["ProjectSubmissionFile", () => client.projectSubmissionFile.count()],
    ["ProjectAttemptAnswer", () => client.projectAttemptAnswer.count()],
    ["ProjectGradeResult", () => client.projectGradeResult.count()],
    ["ProjectValidationCase", () => client.projectValidationCase.count()],
  ];
  for (const [modelName, read] of modelReads) {
    stage = `runtime model read: ${modelName}`;
    await read();
  }
  stage = "runtime trigger verification";
  const triggers = await client.$queryRawUnsafe("SELECT tgname FROM pg_trigger WHERE NOT tgisinternal AND tgenabled <> 'D'");
  for (const name of ["guard_published_version","guard_assessment_item","guard_topic_weight","guard_frozen_question","guard_mcq_option","guard_question_test","guard_question_language","guard_validation_evidence","guard_validation_case","guard_invitation_publication","guard_candidate_attempt","guard_attempt_answer","guard_code_submission","guard_grading_job","guard_grading_question","guard_grading_case"]) if (!triggers.some(t=>t.tgname===name)) throw new Error("Publication immutability trigger missing or disabled.");
  console.log("PASS: recruitlab_app authenticated; identity, authentication, authoring, validation, email, invitation, attempt, single-file grading, multi-file project authoring/submission/grading/reference-validation, and AI models readable; schema/migration/audit restrictions verified.");
  console.log("Database check did not create or list any user accounts.");
} catch (error) {
  console.error(`Database check failed during ${stage}. Code: ${safeErrorCode(error)}.`);
  const errorType = [error?.name, error?.constructor?.name].find(value => typeof value === "string" && /^[A-Za-z][A-Za-z0-9_.]{0,79}$/.test(value)) ?? "UnknownError";
  const causeType = [error?.cause?.name, error?.cause?.constructor?.name].find(value => typeof value === "string" && /^[A-Za-z][A-Za-z0-9_.]{0,79}$/.test(value)) ?? "UnknownError";
  console.error(`Failure type: ${errorType}; cause type: ${causeType}.`);
  let diagnostic = [error?.message, error?.cause?.message].filter(value => typeof value === "string").join(" | ");
  for (const value of [runtimeUrl?.toString(), runtimeUrl?.password, process.env.DATABASE_URL]) {
    if (value) diagnostic = diagnostic.split(value).join("[database credentials hidden]");
  }
  if (runtimeUrl?.password) {
    try { diagnostic = diagnostic.split(decodeURIComponent(runtimeUrl.password)).join("[password hidden]"); } catch {}
  }
  diagnostic = diagnostic.replace(/postgres(?:ql)?:\/\/\S+/gi, "[database URL hidden]").replace(/[\r\n\t]+/g, " ").slice(0, 320).trim();
  if (diagnostic) console.error(`Failure detail: ${diagnostic}`);
  process.exitCode = 1;
} finally {
  if (client) await client.$disconnect();
}

