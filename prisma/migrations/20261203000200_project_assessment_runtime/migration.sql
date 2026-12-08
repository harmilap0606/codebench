CREATE TABLE "ProjectAssessmentItem" (
    "id" UUID NOT NULL,
    "assessmentVersionId" UUID NOT NULL,
    "projectDraftId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "marks" DECIMAL(10,2) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProjectAssessmentItem_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ProjectAssessmentItem_assessmentVersionId_fkey" FOREIGN KEY ("assessmentVersionId") REFERENCES "AssessmentVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ProjectAssessmentItem_projectDraftId_fkey" FOREIGN KEY ("projectDraftId") REFERENCES "ProjectDraft"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ProjectAssessmentItem_position_check" CHECK ("position" > 0),
    CONSTRAINT "ProjectAssessmentItem_marks_check" CHECK ("marks" > 0)
);

CREATE UNIQUE INDEX "ProjectAssessmentItem_projectDraftId_key" ON "ProjectAssessmentItem"("projectDraftId");
CREATE UNIQUE INDEX "ProjectAssessmentItem_assessmentVersionId_position_key" ON "ProjectAssessmentItem"("assessmentVersionId", "position");
CREATE INDEX "ProjectAssessmentItem_assessmentVersionId_position_idx" ON "ProjectAssessmentItem"("assessmentVersionId", "position");

CREATE TABLE "ProjectSubmission" (
    "id" UUID NOT NULL,
    "attemptId" UUID NOT NULL,
    "projectItemId" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "contentHash" CHAR(64) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProjectSubmission_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ProjectSubmission_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "Attempt"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ProjectSubmission_projectItemId_fkey" FOREIGN KEY ("projectItemId") REFERENCES "ProjectAssessmentItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ProjectSubmission_revision_check" CHECK ("revision" > 0)
);

CREATE UNIQUE INDEX "ProjectSubmission_attemptId_projectItemId_revision_key" ON "ProjectSubmission"("attemptId", "projectItemId", "revision");
CREATE INDEX "ProjectSubmission_attemptId_projectItemId_revision_idx" ON "ProjectSubmission"("attemptId", "projectItemId", "revision");

CREATE TABLE "ProjectSubmissionFile" (
    "id" UUID NOT NULL,
    "submissionId" UUID NOT NULL,
    "path" VARCHAR(240) NOT NULL,
    "content" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    CONSTRAINT "ProjectSubmissionFile_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ProjectSubmissionFile_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "ProjectSubmission"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ProjectSubmissionFile_sizeBytes_check" CHECK ("sizeBytes" >= 0)
);

CREATE UNIQUE INDEX "ProjectSubmissionFile_submissionId_path_key" ON "ProjectSubmissionFile"("submissionId", "path");
CREATE INDEX "ProjectSubmissionFile_submissionId_idx" ON "ProjectSubmissionFile"("submissionId");

CREATE TABLE "ProjectAttemptAnswer" (
    "id" UUID NOT NULL,
    "attemptId" UUID NOT NULL,
    "projectItemId" UUID NOT NULL,
    "submissionId" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "ProjectAttemptAnswer_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ProjectAttemptAnswer_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "Attempt"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ProjectAttemptAnswer_projectItemId_fkey" FOREIGN KEY ("projectItemId") REFERENCES "ProjectAssessmentItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ProjectAttemptAnswer_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "ProjectSubmission"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ProjectAttemptAnswer_revision_check" CHECK ("revision" > 0)
);

CREATE UNIQUE INDEX "ProjectAttemptAnswer_submissionId_key" ON "ProjectAttemptAnswer"("submissionId");
CREATE UNIQUE INDEX "ProjectAttemptAnswer_attemptId_projectItemId_key" ON "ProjectAttemptAnswer"("attemptId", "projectItemId");

CREATE TABLE "ProjectGradeResult" (
    "id" UUID NOT NULL,
    "jobId" UUID NOT NULL,
    "projectItemId" UUID NOT NULL,
    "submissionId" UUID,
    "maximumMarks" DECIMAL(10,2) NOT NULL,
    "earnedMarks" DECIMAL(10,2),
    "verdict" VARCHAR(100),
    "caseResults" JSONB,
    CONSTRAINT "ProjectGradeResult_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ProjectGradeResult_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "GradeJob"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ProjectGradeResult_projectItemId_fkey" FOREIGN KEY ("projectItemId") REFERENCES "ProjectAssessmentItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ProjectGradeResult_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "ProjectSubmission"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ProjectGradeResult_maximumMarks_check" CHECK ("maximumMarks" > 0),
    CONSTRAINT "ProjectGradeResult_earnedMarks_check" CHECK ("earnedMarks" IS NULL OR ("earnedMarks" >= 0 AND "earnedMarks" <= "maximumMarks"))
);

CREATE UNIQUE INDEX "ProjectGradeResult_jobId_projectItemId_key" ON "ProjectGradeResult"("jobId", "projectItemId");
CREATE INDEX "ProjectGradeResult_projectItemId_jobId_idx" ON "ProjectGradeResult"("projectItemId", "jobId");
