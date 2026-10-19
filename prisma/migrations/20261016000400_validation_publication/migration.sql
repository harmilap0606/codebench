-- CreateEnum
CREATE TYPE "ValidationState" AS ENUM ('QUEUED', 'RUNNING', 'PASSED', 'FAILED', 'UNAVAILABLE', 'STALE');

-- CreateEnum
CREATE TYPE "ValidationCaseState" AS ENUM ('PENDING', 'RUNNING', 'PASSED', 'FAILED', 'UNAVAILABLE');

-- CreateTable
CREATE TABLE "AssessmentValidation" (
    "id" UUID NOT NULL,
    "assessmentVersionId" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "requestedById" UUID NOT NULL,
    "state" "ValidationState" NOT NULL DEFAULT 'QUEUED',
    "snapshot" JSONB NOT NULL,
    "digest" CHAR(64) NOT NULL,
    "policyVersion" VARCHAR(80) NOT NULL,
    "executionProfile" JSONB NOT NULL,
    "issues" JSONB NOT NULL,
    "leaseOwner" VARCHAR(80),
    "leaseUntil" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "finishedAt" TIMESTAMPTZ(3),

    CONSTRAINT "AssessmentValidation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ValidationCase" (
    "id" UUID NOT NULL,
    "validationId" UUID NOT NULL,
    "ordinal" INTEGER NOT NULL,
    "itemId" UUID NOT NULL,
    "language" "CodingLanguage" NOT NULL,
    "testPosition" INTEGER NOT NULL,
    "state" "ValidationCaseState" NOT NULL DEFAULT 'PENDING',
    "judgeToken" VARCHAR(100),
    "submittedAt" TIMESTAMPTZ(3),
    "statusId" INTEGER,
    "verdict" VARCHAR(100),
    "time" VARCHAR(80),
    "memory" INTEGER,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ValidationCase_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AssessmentValidation_state_leaseUntil_createdAt_idx" ON "AssessmentValidation"("state", "leaseUntil", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AssessmentValidation_assessmentVersionId_revision_key" ON "AssessmentValidation"("assessmentVersionId", "revision");

-- CreateIndex
CREATE INDEX "ValidationCase_validationId_state_idx" ON "ValidationCase"("validationId", "state");

-- CreateIndex
CREATE UNIQUE INDEX "ValidationCase_validationId_ordinal_key" ON "ValidationCase"("validationId", "ordinal");

-- AddForeignKey
ALTER TABLE "AssessmentValidation" ADD CONSTRAINT "AssessmentValidation_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentValidation" ADD CONSTRAINT "AssessmentValidation_assessmentVersionId_fkey" FOREIGN KEY ("assessmentVersionId") REFERENCES "AssessmentVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ValidationCase" ADD CONSTRAINT "ValidationCase_validationId_fkey" FOREIGN KEY ("validationId") REFERENCES "AssessmentValidation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "AssessmentValidation" ADD CONSTRAINT "validation_revision_positive" CHECK (revision > 0);
ALTER TABLE "ValidationCase" ADD CONSTRAINT "validation_case_positions" CHECK (ordinal > 0 AND "testPosition" > 0);
-- A published version and its linked content cannot be rewritten via the runtime DB role.
CREATE FUNCTION recruitlab_guard_published_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN IF NEW.state<>'DRAFT' OR NEW."publishedAt" IS NOT NULL THEN RAISE EXCEPTION 'Assessment versions must start as drafts' USING ERRCODE='23514'; END IF; RETURN NEW; END IF;
 IF OLD.state = 'PUBLISHED' THEN RAISE EXCEPTION 'Published assessment is immutable' USING ERRCODE='23514'; END IF;
 IF TG_OP='UPDATE' AND NEW.state='PUBLISHED' THEN
  IF NEW."publishedAt" IS NULL OR NOT EXISTS(SELECT 1 FROM "AssessmentValidation" v WHERE v."assessmentVersionId"=NEW.id AND v.revision=NEW.revision AND v.state='PASSED') THEN RAISE EXCEPTION 'Validated revision required' USING ERRCODE='23514'; END IF;
  IF EXISTS(SELECT 1 FROM "AssessmentItem" i JOIN "QuestionVersion" q ON q.id=i."questionVersionId" WHERE i."assessmentVersionId"=NEW.id AND q.state<>'FROZEN') THEN RAISE EXCEPTION 'Questions must be frozen' USING ERRCODE='23514'; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER guard_published_version BEFORE INSERT OR UPDATE OR DELETE ON "AssessmentVersion" FOR EACH ROW EXECUTE FUNCTION recruitlab_guard_published_version();

CREATE FUNCTION recruitlab_guard_assessment_child() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE parent_state "AssessmentState";
BEGIN
 IF TG_OP<>'INSERT' THEN SELECT state INTO parent_state FROM "AssessmentVersion" WHERE id=OLD."assessmentVersionId" FOR UPDATE; IF parent_state='PUBLISHED' THEN RAISE EXCEPTION 'Published assessment content is immutable' USING ERRCODE='23514'; END IF; END IF;
 IF TG_OP<>'DELETE' THEN SELECT state INTO parent_state FROM "AssessmentVersion" WHERE id=NEW."assessmentVersionId" FOR UPDATE; IF parent_state='PUBLISHED' THEN RAISE EXCEPTION 'Published assessment content is immutable' USING ERRCODE='23514'; END IF; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER guard_assessment_item BEFORE INSERT OR UPDATE OR DELETE ON "AssessmentItem" FOR EACH ROW EXECUTE FUNCTION recruitlab_guard_assessment_child();
CREATE TRIGGER guard_topic_weight BEFORE INSERT OR UPDATE OR DELETE ON "AssessmentTopicWeight" FOR EACH ROW EXECUTE FUNCTION recruitlab_guard_assessment_child();

CREATE FUNCTION recruitlab_guard_frozen_question() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.state='FROZEN' THEN RAISE EXCEPTION 'Frozen question is immutable' USING ERRCODE='23514'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER guard_frozen_question BEFORE UPDATE OR DELETE ON "QuestionVersion" FOR EACH ROW EXECUTE FUNCTION recruitlab_guard_frozen_question();
CREATE FUNCTION recruitlab_guard_question_child() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE parent_state "QuestionState";
BEGIN
 IF TG_OP<>'INSERT' THEN SELECT state INTO parent_state FROM "QuestionVersion" WHERE id=OLD."questionVersionId" FOR UPDATE; IF parent_state='FROZEN' THEN RAISE EXCEPTION 'Frozen question content is immutable' USING ERRCODE='23514'; END IF; END IF;
 IF TG_OP<>'DELETE' THEN SELECT state INTO parent_state FROM "QuestionVersion" WHERE id=NEW."questionVersionId" FOR UPDATE; IF parent_state='FROZEN' THEN RAISE EXCEPTION 'Frozen question content is immutable' USING ERRCODE='23514'; END IF; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER guard_mcq_option BEFORE INSERT OR UPDATE OR DELETE ON "MCQOption" FOR EACH ROW EXECUTE FUNCTION recruitlab_guard_question_child();
CREATE TRIGGER guard_question_test BEFORE INSERT OR UPDATE OR DELETE ON "QuestionTestCase" FOR EACH ROW EXECUTE FUNCTION recruitlab_guard_question_child();
CREATE TRIGGER guard_question_language BEFORE INSERT OR UPDATE OR DELETE ON "QuestionLanguage" FOR EACH ROW EXECUTE FUNCTION recruitlab_guard_question_child();

CREATE FUNCTION recruitlab_guard_validation_evidence() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Validation evidence is retained' USING ERRCODE='23514'; END IF;
 IF NEW.snapshot IS DISTINCT FROM OLD.snapshot OR NEW.digest IS DISTINCT FROM OLD.digest OR NEW."policyVersion" IS DISTINCT FROM OLD."policyVersion" OR NEW."executionProfile" IS DISTINCT FROM OLD."executionProfile" OR NEW."assessmentVersionId" IS DISTINCT FROM OLD."assessmentVersionId" OR NEW.revision IS DISTINCT FROM OLD.revision OR NEW."requestedById" IS DISTINCT FROM OLD."requestedById" THEN RAISE EXCEPTION 'Validation input evidence is immutable' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM "AssessmentVersion" WHERE id=OLD."assessmentVersionId" AND state='PUBLISHED') THEN RAISE EXCEPTION 'Published validation evidence is immutable' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_validation_evidence BEFORE UPDATE OR DELETE ON "AssessmentValidation" FOR EACH ROW EXECUTE FUNCTION recruitlab_guard_validation_evidence();
CREATE FUNCTION recruitlab_guard_validation_case() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP<>'INSERT' AND EXISTS(SELECT 1 FROM "AssessmentValidation" r JOIN "AssessmentVersion" v ON v.id=r."assessmentVersionId" WHERE r.id=OLD."validationId" AND v.state='PUBLISHED') THEN RAISE EXCEPTION 'Published validation cases are immutable' USING ERRCODE='23514'; END IF;
 IF TG_OP<>'DELETE' AND EXISTS(SELECT 1 FROM "AssessmentValidation" r JOIN "AssessmentVersion" v ON v.id=r."assessmentVersionId" WHERE r.id=NEW."validationId" AND v.state='PUBLISHED') THEN RAISE EXCEPTION 'Published validation cases are immutable' USING ERRCODE='23514'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER guard_validation_case BEFORE INSERT OR UPDATE OR DELETE ON "ValidationCase" FOR EACH ROW EXECUTE FUNCTION recruitlab_guard_validation_case();
