-- CreateEnum
CREATE TYPE "AssessmentState" AS ENUM ('DRAFT', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "QuestionKind" AS ENUM ('MCQ', 'CODING');

-- CreateEnum
CREATE TYPE "QuestionState" AS ENUM ('DRAFT', 'FROZEN');

-- CreateEnum
CREATE TYPE "Difficulty" AS ENUM ('EASY', 'INTERMEDIATE', 'HARD');

-- CreateEnum
CREATE TYPE "CodingLanguage" AS ENUM ('python', 'javascript');

-- CreateEnum
CREATE TYPE "TestVisibility" AS ENUM ('SAMPLE', 'HIDDEN');

-- CreateTable
CREATE TABLE "Assessment" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "archivedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Assessment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssessmentVersion" (
    "id" UUID NOT NULL,
    "assessmentId" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "state" "AssessmentState" NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "title" VARCHAR(160) NOT NULL,
    "jobTitle" VARCHAR(160) NOT NULL,
    "jobDescription" TEXT NOT NULL,
    "skills" TEXT[],
    "experienceLevel" VARCHAR(100) NOT NULL,
    "difficulty" "Difficulty" NOT NULL DEFAULT 'INTERMEDIATE',
    "durationMinutes" INTEGER NOT NULL DEFAULT 60,
    "opensAt" TIMESTAMPTZ(3),
    "closesAt" TIMESTAMPTZ(3),
    "targetMarks" DECIMAL(10,2) NOT NULL DEFAULT 100,
    "desiredMcqCount" INTEGER NOT NULL DEFAULT 1,
    "desiredCodingCount" INTEGER NOT NULL DEFAULT 1,
    "supportedLanguages" "CodingLanguage"[],
    "attemptLimit" INTEGER NOT NULL DEFAULT 1,
    "negativeMarking" BOOLEAN NOT NULL DEFAULT false,
    "resultVisibility" VARCHAR(40) NOT NULL DEFAULT 'RECRUITER_ONLY',
    "publishedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AssessmentVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssessmentTopicWeight" (
    "id" UUID NOT NULL,
    "assessmentVersionId" UUID NOT NULL,
    "topic" VARCHAR(80) NOT NULL,
    "percent" INTEGER NOT NULL,

    CONSTRAINT "AssessmentTopicWeight_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Question" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Question_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuestionVersion" (
    "id" UUID NOT NULL,
    "questionId" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "state" "QuestionState" NOT NULL DEFAULT 'DRAFT',
    "kind" "QuestionKind" NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "statement" TEXT NOT NULL,
    "topic" VARCHAR(80) NOT NULL,
    "difficulty" "Difficulty" NOT NULL,
    "explanation" TEXT,
    "inputFormat" TEXT,
    "outputFormat" TEXT,
    "constraints" TEXT,
    "cpuTimeMs" INTEGER,
    "wallTimeMs" INTEGER,
    "memoryKb" INTEGER,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "QuestionVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssessmentItem" (
    "id" UUID NOT NULL,
    "assessmentVersionId" UUID NOT NULL,
    "questionVersionId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "marks" DECIMAL(10,2) NOT NULL,
    "negativePenalty" DECIMAL(10,2) NOT NULL DEFAULT 0,

    CONSTRAINT "AssessmentItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MCQOption" (
    "id" UUID NOT NULL,
    "questionVersionId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "isCorrect" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "MCQOption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuestionTestCase" (
    "id" UUID NOT NULL,
    "questionVersionId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "visibility" "TestVisibility" NOT NULL,
    "input" TEXT NOT NULL,
    "expectedOutput" TEXT NOT NULL,
    "explanation" TEXT,
    "weight" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "QuestionTestCase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuestionLanguage" (
    "id" UUID NOT NULL,
    "questionVersionId" UUID NOT NULL,
    "language" "CodingLanguage" NOT NULL,
    "starterCode" TEXT NOT NULL,
    "referenceSolution" TEXT NOT NULL,

    CONSTRAINT "QuestionLanguage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Assessment_organizationId_ownerId_createdAt_idx" ON "Assessment"("organizationId", "ownerId", "createdAt");

-- CreateIndex
CREATE INDEX "AssessmentVersion_state_updatedAt_idx" ON "AssessmentVersion"("state", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "AssessmentVersion_assessmentId_version_key" ON "AssessmentVersion"("assessmentId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "AssessmentTopicWeight_assessmentVersionId_topic_key" ON "AssessmentTopicWeight"("assessmentVersionId", "topic");

-- CreateIndex
CREATE INDEX "Question_organizationId_ownerId_idx" ON "Question"("organizationId", "ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "QuestionVersion_questionId_version_key" ON "QuestionVersion"("questionId", "version");

-- CreateIndex
CREATE INDEX "AssessmentItem_questionVersionId_idx" ON "AssessmentItem"("questionVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "AssessmentItem_assessmentVersionId_position_key" ON "AssessmentItem"("assessmentVersionId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "AssessmentItem_assessmentVersionId_questionVersionId_key" ON "AssessmentItem"("assessmentVersionId", "questionVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "MCQOption_questionVersionId_position_key" ON "MCQOption"("questionVersionId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "QuestionTestCase_questionVersionId_position_key" ON "QuestionTestCase"("questionVersionId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "QuestionLanguage_questionVersionId_language_key" ON "QuestionLanguage"("questionVersionId", "language");

-- AddForeignKey
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentVersion" ADD CONSTRAINT "AssessmentVersion_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentTopicWeight" ADD CONSTRAINT "AssessmentTopicWeight_assessmentVersionId_fkey" FOREIGN KEY ("assessmentVersionId") REFERENCES "AssessmentVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Question" ADD CONSTRAINT "Question_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Question" ADD CONSTRAINT "Question_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionVersion" ADD CONSTRAINT "QuestionVersion_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentItem" ADD CONSTRAINT "AssessmentItem_assessmentVersionId_fkey" FOREIGN KEY ("assessmentVersionId") REFERENCES "AssessmentVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentItem" ADD CONSTRAINT "AssessmentItem_questionVersionId_fkey" FOREIGN KEY ("questionVersionId") REFERENCES "QuestionVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MCQOption" ADD CONSTRAINT "MCQOption_questionVersionId_fkey" FOREIGN KEY ("questionVersionId") REFERENCES "QuestionVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionTestCase" ADD CONSTRAINT "QuestionTestCase_questionVersionId_fkey" FOREIGN KEY ("questionVersionId") REFERENCES "QuestionVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionLanguage" ADD CONSTRAINT "QuestionLanguage_questionVersionId_fkey" FOREIGN KEY ("questionVersionId") REFERENCES "QuestionVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- One editable draft per assessment; published versions will be frozen in the publishing milestone.
CREATE UNIQUE INDEX "AssessmentVersion_one_draft" ON "AssessmentVersion"("assessmentId") WHERE "state" = 'DRAFT';
ALTER TABLE "AssessmentVersion" ADD CONSTRAINT "AssessmentVersion_valid_counts"
 CHECK ("revision" > 0 AND "version" > 0 AND "durationMinutes" BETWEEN 1 AND 240 AND "targetMarks" > 0 AND "attemptLimit" = 1 AND "desiredMcqCount" >= 0 AND "desiredCodingCount" >= 0 AND "desiredMcqCount" + "desiredCodingCount" BETWEEN 1 AND 20);
ALTER TABLE "AssessmentVersion" ADD CONSTRAINT "AssessmentVersion_valid_window" CHECK ("opensAt" IS NULL OR "closesAt" IS NULL OR "opensAt" < "closesAt");
ALTER TABLE "AssessmentTopicWeight" ADD CONSTRAINT "AssessmentTopicWeight_percent_range" CHECK ("percent" BETWEEN 1 AND 100);
ALTER TABLE "AssessmentItem" ADD CONSTRAINT "AssessmentItem_valid_marks" CHECK ("position" > 0 AND "marks" > 0 AND "negativePenalty" >= 0 AND "negativePenalty" <= "marks");
ALTER TABLE "QuestionTestCase" ADD CONSTRAINT "QuestionTestCase_scoring_weight" CHECK (("visibility" = 'SAMPLE' AND "weight" = 0) OR ("visibility" = 'HIDDEN' AND "weight" > 0));
CREATE UNIQUE INDEX "MCQOption_one_correct" ON "MCQOption"("questionVersionId") WHERE "isCorrect";
