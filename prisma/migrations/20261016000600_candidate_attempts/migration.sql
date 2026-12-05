-- CreateEnum
CREATE TYPE "AttemptState" AS ENUM ('IN_PROGRESS', 'SUBMITTED', 'EXPIRED');

-- CreateTable
CREATE TABLE "Attempt" (
    "id" UUID NOT NULL,
    "invitationId" UUID NOT NULL,
    "candidateId" UUID NOT NULL,
    "assessmentVersionId" UUID NOT NULL,
    "state" "AttemptState" NOT NULL DEFAULT 'IN_PROGRESS',
    "revision" INTEGER NOT NULL DEFAULT 0,
    "startedAt" TIMESTAMPTZ(3) NOT NULL,
    "deadlineAt" TIMESTAMPTZ(3) NOT NULL,
    "finalizedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Attempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttemptAnswer" (
    "id" UUID NOT NULL,
    "attemptId" UUID NOT NULL,
    "itemId" UUID NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "optionId" UUID,
    "codeSubmissionId" UUID,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AttemptAnswer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CodeSubmission" (
    "id" UUID NOT NULL,
    "attemptId" UUID NOT NULL,
    "itemId" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "language" "CodingLanguage" NOT NULL,
    "sourceCode" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CodeSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Attempt_invitationId_key" ON "Attempt"("invitationId");

-- CreateIndex
CREATE INDEX "Attempt_state_deadlineAt_idx" ON "Attempt"("state", "deadlineAt");

-- CreateIndex
CREATE UNIQUE INDEX "Attempt_candidateId_assessmentVersionId_key" ON "Attempt"("candidateId", "assessmentVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "AttemptAnswer_codeSubmissionId_key" ON "AttemptAnswer"("codeSubmissionId");

-- CreateIndex
CREATE UNIQUE INDEX "AttemptAnswer_attemptId_itemId_key" ON "AttemptAnswer"("attemptId", "itemId");

-- CreateIndex
CREATE INDEX "CodeSubmission_attemptId_createdAt_idx" ON "CodeSubmission"("attemptId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CodeSubmission_attemptId_itemId_revision_key" ON "CodeSubmission"("attemptId", "itemId", "revision");

-- AddForeignKey
ALTER TABLE "Attempt" ADD CONSTRAINT "Attempt_invitationId_fkey" FOREIGN KEY ("invitationId") REFERENCES "Invitation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attempt" ADD CONSTRAINT "Attempt_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attempt" ADD CONSTRAINT "Attempt_assessmentVersionId_fkey" FOREIGN KEY ("assessmentVersionId") REFERENCES "AssessmentVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttemptAnswer" ADD CONSTRAINT "AttemptAnswer_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "Attempt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttemptAnswer" ADD CONSTRAINT "AttemptAnswer_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "AssessmentItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttemptAnswer" ADD CONSTRAINT "AttemptAnswer_optionId_fkey" FOREIGN KEY ("optionId") REFERENCES "MCQOption"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttemptAnswer" ADD CONSTRAINT "AttemptAnswer_codeSubmissionId_fkey" FOREIGN KEY ("codeSubmissionId") REFERENCES "CodeSubmission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CodeSubmission" ADD CONSTRAINT "CodeSubmission_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "Attempt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CodeSubmission" ADD CONSTRAINT "CodeSubmission_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "AssessmentItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "Attempt" ADD CONSTRAINT attempt_time_bounds CHECK ("deadlineAt">"startedAt" AND revision>=0 AND ((state='IN_PROGRESS' AND "finalizedAt" IS NULL) OR (state='SUBMITTED' AND "finalizedAt" IS NOT NULL AND "finalizedAt">="startedAt" AND "finalizedAt"<"deadlineAt") OR (state='EXPIRED' AND "finalizedAt" IS NOT NULL AND "finalizedAt"="deadlineAt")));
ALTER TABLE "AttemptAnswer" ADD CONSTRAINT answer_revision_positive CHECK (revision>0 AND NOT ("optionId" IS NOT NULL AND "codeSubmissionId" IS NOT NULL));
ALTER TABLE "CodeSubmission" ADD CONSTRAINT code_source_bounds CHECK (revision>0 AND octet_length("sourceCode")<=32768);

CREATE FUNCTION recruitlab_guard_attempt() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v record;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Attempt evidence is retained' USING ERRCODE='23514'; END IF;
 IF TG_OP='INSERT' THEN
  SELECT i."candidateId",i.state AS invitation_state,i.email,i."assessmentVersionId",u.status AS user_status,u.email AS user_email,a."archivedAt",o.status AS org_status,vv.state AS version_state,vv."durationMinutes",vv."opensAt",vv."closesAt",vv."attemptLimit"
   INTO v FROM "Invitation" i JOIN "User" u ON u.id=NEW."candidateId" JOIN "AssessmentVersion" vv ON vv.id=i."assessmentVersionId" JOIN "Assessment" a ON a.id=vv."assessmentId" JOIN "Organization" o ON o.id=a."organizationId" WHERE i.id=NEW."invitationId";
  IF NOT FOUND OR v.invitation_state<>'ACCEPTED' OR v."candidateId" IS DISTINCT FROM NEW."candidateId" OR v."assessmentVersionId" IS DISTINCT FROM NEW."assessmentVersionId" OR v.user_status<>'ACTIVE' OR v.email<>v.user_email OR v.version_state<>'PUBLISHED' OR v.org_status<>'ACTIVE' OR v."archivedAt" IS NOT NULL OR v."attemptLimit"<>1 THEN RAISE EXCEPTION 'Eligible accepted assignment required' USING ERRCODE='23514'; END IF;
  IF NEW.state<>'IN_PROGRESS' OR NEW.revision<>0 OR NEW."finalizedAt" IS NOT NULL OR NEW."startedAt">clock_timestamp() OR NEW."startedAt"<clock_timestamp()-interval '30 seconds' OR (v."opensAt" IS NOT NULL AND NEW."startedAt"<v."opensAt") OR (v."closesAt" IS NOT NULL AND NEW."startedAt">=v."closesAt") OR NEW."deadlineAt" IS DISTINCT FROM LEAST(NEW."startedAt"+v."durationMinutes"*interval '1 minute',v."closesAt") THEN RAISE EXCEPTION 'Invalid server attempt timing' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.state<>'IN_PROGRESS' THEN RAISE EXCEPTION 'Finalized attempt is immutable' USING ERRCODE='23514'; END IF;
 IF NEW.id IS DISTINCT FROM OLD.id OR NEW."candidateId" IS DISTINCT FROM OLD."candidateId" OR NEW."invitationId" IS DISTINCT FROM OLD."invitationId" OR NEW."assessmentVersionId" IS DISTINCT FROM OLD."assessmentVersionId" OR NEW."startedAt" IS DISTINCT FROM OLD."startedAt" OR NEW."deadlineAt" IS DISTINCT FROM OLD."deadlineAt" OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt" OR NEW.revision<>OLD.revision+1 THEN RAISE EXCEPTION 'Attempt identity, timing and revisions are protected' USING ERRCODE='23514'; END IF;
 IF NEW.state='EXPIRED' AND clock_timestamp()<OLD."deadlineAt" THEN RAISE EXCEPTION 'Attempt deadline not reached' USING ERRCODE='23514'; END IF;
 IF NEW.state='SUBMITTED' AND (NEW."finalizedAt">clock_timestamp() OR NEW."finalizedAt"<OLD."startedAt") THEN RAISE EXCEPTION 'Invalid finalization time' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_candidate_attempt BEFORE INSERT OR UPDATE OR DELETE ON "Attempt" FOR EACH ROW EXECUTE FUNCTION recruitlab_guard_attempt();

CREATE FUNCTION recruitlab_guard_attempt_answer() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE a record; q record; c record;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Answer evidence is retained' USING ERRCODE='23514'; END IF;
 IF TG_OP='UPDATE' AND (NEW.id IS DISTINCT FROM OLD.id OR NEW."attemptId" IS DISTINCT FROM OLD."attemptId" OR NEW."itemId" IS DISTINCT FROM OLD."itemId" OR NEW.revision<>OLD.revision+1) THEN RAISE EXCEPTION 'Answer identity and revision are protected' USING ERRCODE='23514'; END IF;
 IF TG_OP='INSERT' AND NEW.revision<>1 THEN RAISE EXCEPTION 'Answer must begin at revision one' USING ERRCODE='23514'; END IF;
 SELECT * INTO a FROM "Attempt" WHERE id=NEW."attemptId" FOR UPDATE;
 IF NOT FOUND OR a.state<>'IN_PROGRESS' OR clock_timestamp()>=a."deadlineAt" THEN RAISE EXCEPTION 'Attempt is closed to answer changes' USING ERRCODE='23514'; END IF;
 SELECT i."assessmentVersionId",i."questionVersionId",v.kind INTO q FROM "AssessmentItem" i JOIN "QuestionVersion" v ON v.id=i."questionVersionId" WHERE i.id=NEW."itemId";
 IF NOT FOUND OR q."assessmentVersionId"<>a."assessmentVersionId" THEN RAISE EXCEPTION 'Question not in attempt version' USING ERRCODE='23514'; END IF;
 IF q.kind='MCQ' THEN
  IF NEW."codeSubmissionId" IS NOT NULL OR (NEW."optionId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "MCQOption" WHERE id=NEW."optionId" AND "questionVersionId"=q."questionVersionId")) THEN RAISE EXCEPTION 'Invalid MCQ answer' USING ERRCODE='23514'; END IF;
 ELSE
  SELECT * INTO c FROM "CodeSubmission" WHERE id=NEW."codeSubmissionId";
  IF NEW."optionId" IS NOT NULL OR NOT FOUND OR c."attemptId"<>NEW."attemptId" OR c."itemId"<>NEW."itemId" OR c.revision<>NEW.revision THEN RAISE EXCEPTION 'Code revision does not match answer' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_attempt_answer BEFORE INSERT OR UPDATE OR DELETE ON "AttemptAnswer" FOR EACH ROW EXECUTE FUNCTION recruitlab_guard_attempt_answer();

CREATE FUNCTION recruitlab_guard_code_submission() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE a record; q record;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Saved code revisions are immutable' USING ERRCODE='23514'; END IF;
 SELECT * INTO a FROM "Attempt" WHERE id=NEW."attemptId" FOR UPDATE;
 IF NOT FOUND OR a.state<>'IN_PROGRESS' OR clock_timestamp()>=a."deadlineAt" THEN RAISE EXCEPTION 'Attempt is closed to code changes' USING ERRCODE='23514'; END IF;
 SELECT i."assessmentVersionId",i."questionVersionId",v.kind INTO q FROM "AssessmentItem" i JOIN "QuestionVersion" v ON v.id=i."questionVersionId" WHERE i.id=NEW."itemId";
 IF NOT FOUND OR q.kind<>'CODING' OR q."assessmentVersionId"<>a."assessmentVersionId" OR NOT EXISTS(SELECT 1 FROM "QuestionLanguage" l JOIN "AssessmentVersion" vv ON vv.id=a."assessmentVersionId" WHERE l."questionVersionId"=q."questionVersionId" AND l.language=NEW.language AND NEW.language=ANY(vv."supportedLanguages")) THEN RAISE EXCEPTION 'Invalid coding question or language' USING ERRCODE='23514'; END IF;
 IF (SELECT count(*) FROM "CodeSubmission" WHERE "attemptId"=NEW."attemptId")>=2000 THEN RAISE EXCEPTION 'Code revision limit reached' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_code_submission BEFORE INSERT OR UPDATE OR DELETE ON "CodeSubmission" FOR EACH ROW EXECUTE FUNCTION recruitlab_guard_code_submission();
