CREATE TYPE "CodeEvaluationState" AS ENUM (
  'PENDING',
  'RUNNING',
  'COMPLETED',
  'FAILED'
);

CREATE TABLE "CodeEvaluation" (
  "id" UUID NOT NULL,
  "gradeQuestionId" UUID NOT NULL,
  "language" "CodingLanguage" NOT NULL,
  "sourceDigest" CHAR(64) NOT NULL,
  "analyzerVersion" VARCHAR(80) NOT NULL,
  "state" "CodeEvaluationState" NOT NULL DEFAULT 'PENDING',
  "metrics" JSONB,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "leaseOwner" VARCHAR(80),
  "leaseUntil" TIMESTAMPTZ(3),
  "errorCode" VARCHAR(100),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  "computedAt" TIMESTAMPTZ(3),

  CONSTRAINT "CodeEvaluation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CodeEvaluation_attempts_bounded"
    CHECK ("attempts" BETWEEN 0 AND 3),
  CONSTRAINT "CodeEvaluation_source_digest_hex"
    CHECK ("sourceDigest" ~ '^[0-9a-f]{64}$'),
  CONSTRAINT "CodeEvaluation_lease_pair"
    CHECK (("leaseOwner" IS NULL) = ("leaseUntil" IS NULL)),
  CONSTRAINT "CodeEvaluation_running_lease"
    CHECK ("state" = 'RUNNING' OR "leaseOwner" IS NULL),
  CONSTRAINT "CodeEvaluation_completed_metrics"
    CHECK (
      ("state" = 'COMPLETED')
      = ("metrics" IS NOT NULL AND "computedAt" IS NOT NULL)
    ),
  CONSTRAINT "CodeEvaluation_failure_code"
    CHECK ("state" <> 'FAILED' OR "errorCode" IS NOT NULL)
);

CREATE UNIQUE INDEX "CodeEvaluation_gradeQuestionId_key"
  ON "CodeEvaluation"("gradeQuestionId");
CREATE INDEX "CodeEvaluation_state_leaseUntil_createdAt_idx"
  ON "CodeEvaluation"("state", "leaseUntil", "createdAt");

ALTER TABLE "CodeEvaluation"
  ADD CONSTRAINT "CodeEvaluation_gradeQuestionId_fkey"
  FOREIGN KEY ("gradeQuestionId") REFERENCES "GradeQuestion"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
