CREATE TYPE "ProjectDraftState" AS ENUM ('DRAFT', 'READY', 'FAILED', 'ARCHIVED');
CREATE TYPE "ProjectFileRole" AS ENUM ('CANDIDATE', 'VISIBLE_TEST', 'PRIVATE_GRADER', 'REFERENCE', 'RUNTIME');

CREATE TABLE "ProjectDraft" (
  "id" UUID NOT NULL,
  "assessmentVersionId" UUID NOT NULL,
  "createdById" UUID NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "state" "ProjectDraftState" NOT NULL DEFAULT 'DRAFT',
  "title" VARCHAR(160) NOT NULL,
  "description" TEXT NOT NULL,
  "difficulty" "Difficulty" NOT NULL DEFAULT 'INTERMEDIATE',
  "durationMinutes" INTEGER NOT NULL DEFAULT 45,
  "runtimeProfileId" VARCHAR(120) NOT NULL,
  "commands" JSONB NOT NULL,
  "previewEnabled" BOOLEAN NOT NULL DEFAULT false,
  "previewPort" INTEGER,
  "contentHash" CHAR(64) NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "ProjectDraft_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ProjectDraft_durationMinutes_check" CHECK ("durationMinutes" BETWEEN 1 AND 480),
  CONSTRAINT "ProjectDraft_previewPort_check" CHECK ("previewPort" IS NULL OR "previewPort" BETWEEN 1024 AND 65535),
  CONSTRAINT "ProjectDraft_assessmentVersionId_fkey" FOREIGN KEY ("assessmentVersionId") REFERENCES "AssessmentVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ProjectDraft_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "ProjectDraftFile" (
  "id" UUID NOT NULL,
  "projectDraftId" UUID NOT NULL,
  "path" VARCHAR(240) NOT NULL,
  "role" "ProjectFileRole" NOT NULL,
  "encoding" VARCHAR(20) NOT NULL DEFAULT 'utf-8',
  "content" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL,
  "sha256" CHAR(64) NOT NULL,
  "editable" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "ProjectDraftFile_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ProjectDraftFile_sizeBytes_check" CHECK ("sizeBytes" BETWEEN 0 AND 1048576),
  CONSTRAINT "ProjectDraftFile_projectDraftId_fkey" FOREIGN KEY ("projectDraftId") REFERENCES "ProjectDraft"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "ProjectDraftFile_projectDraftId_path_key" ON "ProjectDraftFile"("projectDraftId", "path");
CREATE INDEX "ProjectDraft_assessmentVersionId_state_updatedAt_idx" ON "ProjectDraft"("assessmentVersionId", "state", "updatedAt");
CREATE INDEX "ProjectDraft_createdById_createdAt_idx" ON "ProjectDraft"("createdById", "createdAt");
CREATE INDEX "ProjectDraftFile_projectDraftId_role_idx" ON "ProjectDraftFile"("projectDraftId", "role");

