export const foundationTables = ["AuditLog", "AuthSession", "Membership", "Organization", "User", "AuthRateLimit", "Assessment", "AssessmentVersion", "AssessmentTopicWeight", "Question", "QuestionVersion", "AssessmentItem", "MCQOption", "QuestionTestCase", "QuestionLanguage", "AssessmentValidation", "ValidationCase", "Invitation", "EmailOutbox", "EmailVerification", "EmailVerificationOutbox", "PasswordReset", "PasswordResetOutbox", "RecruiterAccessRequest", "Attempt", "AttemptAnswer", "CodeSubmission", "GradeJob", "GradeQuestion", "GradeCase", "CodeEvaluation", "AiGenerationJob", "AiGeneratedItem", "AiProposal", "AiUsage", "ScoringRubric", "LeaderboardEntry", "EvaluationOverride", "ProjectDraft", "ProjectDraftFile", "ProjectGenerationJob", "ProjectAssessmentItem", "ProjectSubmission", "ProjectSubmissionFile", "ProjectAttemptAnswer", "ProjectGradeResult", "ProjectValidationCase", "ProctorEvent", "ProctorSnapshot"];
export const migrationName = "20261016000100_identity_foundation";
export const migrationNames = [migrationName, "20261016000200_auth_rate_limits", "20261016000300_assessment_drafts", "20261016000400_validation_publication", "20261016000500_invitations_email", "20261016000600_candidate_attempts", "20261016000700_candidate_grading", "20261019000100_standalone_email_verification", "20261023000100_recruiter_access_requests", "20261029000100_ai_agent_foundation", "20261103000100_leaderboard_foundation", "20261103000200_function_based_coding", "20261116000100_static_code_metrics", "20261117000100_multilingual_assessments", "20261126000100_validation_policy_version_length", "20261202000100_project_draft_authoring", "20261203000100_project_generation_jobs", "20261203000200_project_assessment_runtime", "20261203000300_project_grade_lifecycle", "20261203000400_project_reference_validation", "20261206000100_project_only_assessment_counts", "20261206000200_proctoring", "20261206000300_assessment_proctor_mode", "20261206000400_proctor_consent_version", "20261206000300_password_reset", "20261208000100_project_grade_job_totals", "20261210000100_published_result_visibility", "20261211000100_reconcile_endpoint_only_grade_retry"];

export function checkConnectionUrl(value, expectedUser, expectedDatabase) {
  if (!value) throw new Error("Missing database configuration.");
  let url;
  try { url = new URL(value); } catch { throw new Error("Invalid database URL; its value is intentionally hidden."); }
  if (!["postgresql:", "postgres:"].includes(url.protocol)) throw new Error("Expected a PostgreSQL connection.");
  if (decodeURIComponent(url.username) !== expectedUser) throw new Error(`Expected database account ${expectedUser}.`);
  if (decodeURIComponent(url.pathname.slice(1)) !== expectedDatabase) throw new Error(`Expected database ${expectedDatabase}.`);
  if (!url.password) throw new Error("Database password is missing.");
  if (url.searchParams.has("schema") && url.searchParams.get("schema") !== "public") throw new Error("This foundation patch requires the public schema.");
  return url;
}

export function checkIdentity(row, expectedUser, expectedDatabase) {
  if (!row || row.username !== expectedUser || row.database !== expectedDatabase) throw new Error("Connected database identity does not match configuration.");
  if (row.isSuperuser || row.canCreateDb || row.canCreateRole) throw new Error("Refusing an overprivileged database account.");
}

export function checkFoundationTables(tableNames) {
  const allowed = new Set([...foundationTables, "_prisma_migrations"]);
  if (tableNames.some(name => !allowed.has(name))) throw new Error("Existing unrelated tables detected. Stop and request a migration review; do not reset the database.");
  if (tableNames.length && !tableNames.includes("_prisma_migrations")) throw new Error("Existing unmanaged tables detected. Stop; do not reset or baseline automatically.");
}

export const identityQuery = `SELECT current_database() AS database, current_user AS username,
  rolsuper AS "isSuperuser", rolcreatedb AS "canCreateDb", rolcreaterole AS "canCreateRole"
  FROM pg_roles WHERE rolname = current_user`;

export function safeErrorCode(error) {
  const candidates = [error?.code, error?.errorCode, error?.cause?.code, error?.cause?.errorCode];
  const code = candidates.find(value => typeof value === "string" && /^[A-Z0-9_]{2,20}$/.test(value));
  return code ?? "CHECK_FAILED";
}

