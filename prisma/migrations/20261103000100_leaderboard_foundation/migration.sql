CREATE TYPE "LeaderboardEntryState" AS ENUM ('PROVISIONAL', 'READY');

CREATE TABLE "ScoringRubric" (
  "id" UUID NOT NULL,
  "assessmentVersionId" UUID NOT NULL,
  "version" INTEGER NOT NULL,
  "correctnessWeight" INTEGER NOT NULL,
  "runtimeWeight" INTEGER NOT NULL,
  "createdById" UUID NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ScoringRubric_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "LeaderboardEntry" (
  "id" UUID NOT NULL,
  "attemptId" UUID NOT NULL,
  "assessmentVersionId" UUID NOT NULL,
  "gradeJobId" UUID,
  "rubricVersion" INTEGER NOT NULL,
  "correctnessScore" DECIMAL(5,2),
  "runtimeScore" DECIMAL(5,2),
  "score" DECIMAL(5,2),
  "rank" INTEGER,
  "tieGroup" INTEGER,
  "state" "LeaderboardEntryState" NOT NULL DEFAULT 'PROVISIONAL',
  "breakdown" JSONB NOT NULL,
  "inputDigest" CHAR(64) NOT NULL,
  "computedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "LeaderboardEntry_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "EvaluationOverride" (
  "id" UUID NOT NULL,
  "attemptId" UUID NOT NULL,
  "assessmentVersionId" UUID NOT NULL,
  "rubricVersion" INTEGER NOT NULL,
  "beforeScore" DECIMAL(5,2),
  "afterScore" DECIMAL(5,2) NOT NULL,
  "reason" VARCHAR(1000) NOT NULL,
  "actorId" UUID NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "EvaluationOverride_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "ScoringRubric"
  ADD CONSTRAINT "ScoringRubric_weights_bounded"
  CHECK (
    "correctnessWeight" BETWEEN 0 AND 100
    AND "runtimeWeight" BETWEEN 0 AND 100
    AND "correctnessWeight" + "runtimeWeight" = 100
  );
ALTER TABLE "LeaderboardEntry"
  ADD CONSTRAINT "LeaderboardEntry_scores_bounded"
  CHECK (
    ("correctnessScore" IS NULL OR "correctnessScore" BETWEEN 0 AND 100)
    AND ("runtimeScore" IS NULL OR "runtimeScore" BETWEEN 0 AND 100)
    AND ("score" IS NULL OR "score" BETWEEN 0 AND 100)
  ),
  ADD CONSTRAINT "LeaderboardEntry_rank_pair"
  CHECK (
    ("rank" IS NULL) = ("tieGroup" IS NULL)
    AND ("rank" IS NULL OR "rank" > 0)
    AND ("tieGroup" IS NULL OR "tieGroup" > 0)
    AND ("score" IS NULL) = ("rank" IS NULL)
    AND ("state" <> 'READY' OR "score" IS NOT NULL)
  ),
  ADD CONSTRAINT "LeaderboardEntry_digest_hex"
  CHECK ("inputDigest" ~ '^[0-9a-f]{64}$');
ALTER TABLE "EvaluationOverride"
  ADD CONSTRAINT "EvaluationOverride_scores_bounded"
  CHECK (
    ("beforeScore" IS NULL OR "beforeScore" BETWEEN 0 AND 100)
    AND "afterScore" BETWEEN 0 AND 100
  ),
  ADD CONSTRAINT "EvaluationOverride_reason_nonempty"
  CHECK (length(btrim("reason")) BETWEEN 5 AND 1000);

CREATE UNIQUE INDEX "ScoringRubric_assessmentVersionId_version_key"
  ON "ScoringRubric"("assessmentVersionId", "version");
CREATE INDEX "ScoringRubric_assessmentVersionId_createdAt_idx"
  ON "ScoringRubric"("assessmentVersionId", "createdAt");
CREATE UNIQUE INDEX "LeaderboardEntry_attemptId_key"
  ON "LeaderboardEntry"("attemptId");
CREATE INDEX "LeaderboardEntry_assessmentVersionId_rank_idx"
  ON "LeaderboardEntry"("assessmentVersionId", "rank");
CREATE INDEX "LeaderboardEntry_assessmentVersionId_state_idx"
  ON "LeaderboardEntry"("assessmentVersionId", "state");
CREATE INDEX "EvaluationOverride_attemptId_rubricVersion_createdAt_idx"
  ON "EvaluationOverride"("attemptId", "rubricVersion", "createdAt");
CREATE INDEX "EvaluationOverride_assessmentVersionId_createdAt_idx"
  ON "EvaluationOverride"("assessmentVersionId", "createdAt");

ALTER TABLE "ScoringRubric"
  ADD CONSTRAINT "ScoringRubric_assessmentVersionId_fkey"
  FOREIGN KEY ("assessmentVersionId") REFERENCES "AssessmentVersion"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ScoringRubric"
  ADD CONSTRAINT "ScoringRubric_createdById_fkey"
  FOREIGN KEY ("createdById") REFERENCES "User"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LeaderboardEntry"
  ADD CONSTRAINT "LeaderboardEntry_attemptId_fkey"
  FOREIGN KEY ("attemptId") REFERENCES "Attempt"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LeaderboardEntry"
  ADD CONSTRAINT "LeaderboardEntry_assessmentVersionId_fkey"
  FOREIGN KEY ("assessmentVersionId") REFERENCES "AssessmentVersion"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LeaderboardEntry"
  ADD CONSTRAINT "LeaderboardEntry_gradeJobId_fkey"
  FOREIGN KEY ("gradeJobId") REFERENCES "GradeJob"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "EvaluationOverride"
  ADD CONSTRAINT "EvaluationOverride_attemptId_fkey"
  FOREIGN KEY ("attemptId") REFERENCES "Attempt"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "EvaluationOverride"
  ADD CONSTRAINT "EvaluationOverride_assessmentVersionId_fkey"
  FOREIGN KEY ("assessmentVersionId") REFERENCES "AssessmentVersion"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "EvaluationOverride"
  ADD CONSTRAINT "EvaluationOverride_actorId_fkey"
  FOREIGN KEY ("actorId") REFERENCES "User"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
