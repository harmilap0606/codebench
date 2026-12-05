CREATE TYPE "ProjectGenerationState" AS ENUM ('QUEUED', 'RUNNING', 'NEEDS_REVIEW', 'FAILED', 'ACCEPTED', 'DISCARDED');

CREATE TABLE "ProjectGenerationJob" (
  "id" UUID NOT NULL,
  "projectDraftId" UUID NOT NULL,
  "createdById" UUID NOT NULL,
  "revision" INTEGER NOT NULL,
  "prompt" VARCHAR(16000) NOT NULL,
  "provider" VARCHAR(40) NOT NULL,
  "model" VARCHAR(120) NOT NULL,
  "promptVersion" VARCHAR(80) NOT NULL,
  "result" JSONB,
  "status" "ProjectGenerationState" NOT NULL DEFAULT 'QUEUED',
  "progress" INTEGER NOT NULL DEFAULT 0,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "lockedAt" TIMESTAMPTZ(3),
  "lockedBy" VARCHAR(80),
  "error" VARCHAR(1000),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "ProjectGenerationJob_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ProjectGenerationJob_revision_check" CHECK ("revision" > 0),
  CONSTRAINT "ProjectGenerationJob_progress_check" CHECK ("progress" BETWEEN 0 AND 100),
  CONSTRAINT "ProjectGenerationJob_attempts_check" CHECK ("attempts" BETWEEN 0 AND 3),
  CONSTRAINT "ProjectGenerationJob_projectDraftId_fkey" FOREIGN KEY ("projectDraftId") REFERENCES "ProjectDraft"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ProjectGenerationJob_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "ProjectGenerationJob_projectDraftId_status_createdAt_idx" ON "ProjectGenerationJob"("projectDraftId", "status", "createdAt");
CREATE INDEX "ProjectGenerationJob_status_lockedAt_createdAt_idx" ON "ProjectGenerationJob"("status", "lockedAt", "createdAt");
CREATE INDEX "ProjectGenerationJob_createdById_createdAt_idx" ON "ProjectGenerationJob"("createdById", "createdAt");
