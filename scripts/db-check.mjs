import { PrismaClient } from "@prisma/client";
import { checkConnectionUrl, checkIdentity, foundationTables, identityQuery, safeErrorCode } from "./db-safety.mjs";
let client;
let stage = "runtime configuration";
try {
  checkConnectionUrl(process.env.DATABASE_URL, "recruitlab_app", "recruitlab");
  client = new PrismaClient();
  stage = "runtime authentication";
  const [identity] = await client.$queryRawUnsafe(identityQuery);
  checkIdentity(identity, "recruitlab_app", "recruitlab");
  stage = "foundation table verification";
  const rows = await client.$queryRawUnsafe("SELECT tablename FROM pg_tables WHERE schemaname = 'public'");
  const names = rows.map(row => row.tablename);
  for (const name of foundationTables) if (!names.includes(name)) throw new Error("Foundation tables are missing; apply the migration first.");
  const [privileges] = await client.$queryRawUnsafe(`SELECT
    has_schema_privilege(current_user, 'public', 'CREATE') AS "canCreate",
    has_table_privilege(current_user, 'public."_prisma_migrations"', 'UPDATE') AS "canEditMigrations",
    has_table_privilege(current_user, 'public."AuditLog"', 'UPDATE') AS "canEditAudit",
    has_table_privilege(current_user, 'public."AuditLog"', 'DELETE') AS "canDeleteAudit"`);
  if (Object.values(privileges).some(Boolean)) throw new Error("Runtime privileges are too broad; request a permission review.");
  // Actual model reads verify that client generation and SELECT permissions work.
  await client.user.count();
  await client.authSession.count();
  await client.organization.count();
  await client.membership.count();
  await client.auditLog.count();
  await client.authRateLimit.count();
  await client.assessment.count();
  await client.assessmentVersion.count();
  await client.questionVersion.count();
  await client.assessmentValidation.count();
  await client.validationCase.count();
  await client.invitation.count();
  await client.emailOutbox.count();
  await client.emailVerification.count();
  await client.emailVerificationOutbox.count();
  await client.attempt.count();
  await client.attemptAnswer.count();
  await client.codeSubmission.count();
  await client.gradeJob.count();
  await client.gradeQuestion.count();
  await client.gradeCase.count();
  await client.aiGenerationJob.count();
  await client.aiGeneratedItem.count();
  await client.aiProposal.count();
  await client.aiUsage.count();
  const triggers = await client.$queryRawUnsafe("SELECT tgname FROM pg_trigger WHERE NOT tgisinternal AND tgenabled <> 'D'");
  for (const name of ["guard_published_version","guard_assessment_item","guard_topic_weight","guard_frozen_question","guard_mcq_option","guard_question_test","guard_question_language","guard_validation_evidence","guard_validation_case","guard_invitation_publication","guard_candidate_attempt","guard_attempt_answer","guard_code_submission","guard_grading_job","guard_grading_question","guard_grading_case"]) if (!triggers.some(t=>t.tgname===name)) throw new Error("Publication immutability trigger missing or disabled.");
  console.log("PASS: recruitlab_app authenticated, identity, authentication, authoring, validation, email, invitation, attempt, grading and AI models readable, schema/migration/audit restrictions verified.");
  console.log("Database check did not create or list any user accounts.");
} catch (error) {
  console.error(`Database check failed during ${stage}. Code: ${safeErrorCode(error)}.`);
  if (error?.constructor === Error) console.error(error.message);
  process.exitCode = 1;
} finally {
  if (client) await client.$disconnect();
}
