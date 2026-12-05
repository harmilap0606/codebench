CREATE TYPE "ProjectValidationState" AS ENUM ('PENDING', 'RUNNING', 'PASSED', 'FAILED', 'UNAVAILABLE');

CREATE TABLE "ProjectValidationCase" (
    "id" UUID NOT NULL,
    "validationId" UUID NOT NULL,
    "projectItemId" UUID NOT NULL,
    "runtimeProfileId" VARCHAR(120) NOT NULL,
    "imageDigest" CHAR(71) NOT NULL,
    "referenceDigest" CHAR(64) NOT NULL,
    "privateTestDigest" CHAR(64) NOT NULL,
    "state" "ProjectValidationState" NOT NULL DEFAULT 'PENDING',
    "runnerJobId" VARCHAR(100),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "errorCode" VARCHAR(100),
    "caseResults" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "ProjectValidationCase_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ProjectValidationCase_attempts_check" CHECK ("attempts" >= 0),
    CONSTRAINT "ProjectValidationCase_validationId_fkey" FOREIGN KEY ("validationId") REFERENCES "AssessmentValidation"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ProjectValidationCase_projectItemId_fkey" FOREIGN KEY ("projectItemId") REFERENCES "ProjectAssessmentItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "ProjectValidationCase_validationId_projectItemId_key" ON "ProjectValidationCase"("validationId", "projectItemId");
CREATE INDEX "ProjectValidationCase_validationId_state_idx" ON "ProjectValidationCase"("validationId", "state");
