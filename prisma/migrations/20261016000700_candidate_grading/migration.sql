-- CreateEnum
CREATE TYPE "GradeKind" AS ENUM ('SAMPLE', 'FINAL');

-- CreateEnum
CREATE TYPE "GradeState" AS ENUM ('QUEUED', 'RUNNING', 'COMPLETED', 'UNAVAILABLE', 'CANCELLED');

-- CreateTable
CREATE TABLE "GradeJob" (
    "id" UUID NOT NULL,
    "attemptId" UUID NOT NULL,
    "requestKey" VARCHAR(100) NOT NULL,
    "kind" "GradeKind" NOT NULL,
    "state" "GradeState" NOT NULL DEFAULT 'QUEUED',
    "policyVersion" VARCHAR(100) NOT NULL,
    "executionProfile" JSONB NOT NULL,
    "maximumMarks" DECIMAL(10,2) NOT NULL,
    "totalMarks" DECIMAL(10,2),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leaseOwner" VARCHAR(80),
    "leaseUntil" TIMESTAMPTZ(3),
    "errorCode" VARCHAR(100),
    "finishedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "GradeJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GradeQuestion" (
    "id" UUID NOT NULL,
    "jobId" UUID NOT NULL,
    "itemId" UUID NOT NULL,
    "optionId" UUID,
    "codeSubmissionId" UUID,
    "maximumMarks" DECIMAL(10,2) NOT NULL,
    "earnedMarks" DECIMAL(10,2),
    "verdict" VARCHAR(100),

    CONSTRAINT "GradeQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GradeCase" (
    "id" UUID NOT NULL,
    "questionId" UUID NOT NULL,
    "testCaseId" UUID NOT NULL,
    "state" "ValidationCaseState" NOT NULL DEFAULT 'PENDING',
    "judgeToken" VARCHAR(100),
    "submittedAt" TIMESTAMPTZ(3),
    "statusId" INTEGER,
    "verdict" VARCHAR(100),
    "time" VARCHAR(80),
    "memory" INTEGER,
    "actualOutput" VARCHAR(8000),
    "diagnostic" VARCHAR(8000),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "GradeCase_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GradeJob_requestKey_key" ON "GradeJob"("requestKey");

-- CreateIndex
CREATE INDEX "GradeJob_state_nextAttemptAt_leaseUntil_updatedAt_idx" ON "GradeJob"("state", "nextAttemptAt", "leaseUntil", "updatedAt");

-- CreateIndex
CREATE INDEX "GradeJob_attemptId_kind_idx" ON "GradeJob"("attemptId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "GradeQuestion_jobId_itemId_key" ON "GradeQuestion"("jobId", "itemId");

-- CreateIndex
CREATE UNIQUE INDEX "GradeCase_questionId_testCaseId_key" ON "GradeCase"("questionId", "testCaseId");

-- AddForeignKey
ALTER TABLE "GradeJob" ADD CONSTRAINT "GradeJob_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "Attempt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GradeQuestion" ADD CONSTRAINT "GradeQuestion_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "GradeJob"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GradeQuestion" ADD CONSTRAINT "GradeQuestion_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "AssessmentItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GradeQuestion" ADD CONSTRAINT "GradeQuestion_optionId_fkey" FOREIGN KEY ("optionId") REFERENCES "MCQOption"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GradeQuestion" ADD CONSTRAINT "GradeQuestion_codeSubmissionId_fkey" FOREIGN KEY ("codeSubmissionId") REFERENCES "CodeSubmission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GradeCase" ADD CONSTRAINT "GradeCase_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "GradeQuestion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GradeCase" ADD CONSTRAINT "GradeCase_testCaseId_fkey" FOREIGN KEY ("testCaseId") REFERENCES "QuestionTestCase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Existing frozen content/answer guards remain in force. New evidence is additive.
CREATE FUNCTION guard_grading_job_fn() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE a "Attempt"%ROWTYPE; v "AssessmentVersion"%ROWTYPE; n integer; expected numeric;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Grading history is retained'; END IF;
 SELECT * INTO a FROM "Attempt" WHERE id=NEW."attemptId";
 SELECT * INTO v FROM "AssessmentVersion" WHERE id=a."assessmentVersionId";
 IF TG_OP='INSERT' THEN
  IF NEW.state<>'QUEUED' OR NEW."totalMarks" IS NOT NULL OR NEW.attempts<>0 OR NEW."policyVersion"<>'deterministic-v1:weighted-hidden:half-up:floor-total-zero' THEN RAISE EXCEPTION 'Invalid new grading job'; END IF;
  IF NEW.kind='FINAL' AND (a.state='IN_PROGRESS' OR NEW."requestKey"<>'final:'||a.id::text OR NEW."maximumMarks"<>v."targetMarks") THEN RAISE EXCEPTION 'Final grading requires frozen answers'; END IF;
  IF NEW.kind='SAMPLE' AND (a.state<>'IN_PROGRESS' OR a."deadlineAt"<=clock_timestamp() OR NEW."requestKey" NOT LIKE 'sample:%') THEN RAISE EXCEPTION 'Samples require an open attempt'; END IF;
 ELSE
  IF OLD.state IN ('COMPLETED','CANCELLED') OR (NEW.id,NEW."attemptId",NEW.kind,NEW."requestKey",NEW."policyVersion",NEW."executionProfile",NEW."maximumMarks",NEW."createdAt") IS DISTINCT FROM (OLD.id,OLD."attemptId",OLD.kind,OLD."requestKey",OLD."policyVersion",OLD."executionProfile",OLD."maximumMarks",OLD."createdAt") THEN RAISE EXCEPTION 'Immutable grading identity or terminal evidence'; END IF;
  IF NEW.attempts<OLD.attempts OR NEW.attempts>OLD.attempts+1 OR NEW.attempts>6 THEN RAISE EXCEPTION 'Invalid grading retry count'; END IF;
 END IF;
 IF NEW.state<>'COMPLETED' AND NEW."totalMarks" IS NOT NULL THEN RAISE EXCEPTION 'Incomplete jobs cannot have a score'; END IF;
 IF NEW.state='COMPLETED' THEN
  SELECT count(*) INTO n FROM "GradeQuestion" WHERE "jobId"=NEW.id;
  IF n<>(CASE WHEN NEW.kind='SAMPLE' THEN 1 ELSE (SELECT count(*) FROM "AssessmentItem" WHERE "assessmentVersionId"=a."assessmentVersionId") END) THEN RAISE EXCEPTION 'Incomplete grading question set'; END IF;
  IF EXISTS(SELECT 1 FROM "GradeQuestion" q JOIN "AssessmentItem" i ON i.id=q."itemId" JOIN "QuestionVersion" qv ON qv.id=i."questionVersionId" LEFT JOIN "CodeSubmission" cs ON cs.id=q."codeSubmissionId" WHERE q."jobId"=NEW.id AND qv.kind='CODING' AND btrim(COALESCE(cs."sourceCode",''), E' \t\n\r\f'||chr(11))<>'' AND ((SELECT count(*) FROM "GradeCase" c WHERE c."questionId"=q.id)<>(SELECT count(*) FROM "QuestionTestCase" t WHERE t."questionVersionId"=qv.id AND t.visibility::text=CASE WHEN NEW.kind='SAMPLE' THEN 'SAMPLE' ELSE 'HIDDEN' END) OR NOT EXISTS(SELECT 1 FROM "GradeCase" c WHERE c."questionId"=q.id) OR EXISTS(SELECT 1 FROM "GradeCase" c WHERE c."questionId"=q.id AND c.state NOT IN ('PASSED','FAILED')))) THEN RAISE EXCEPTION 'Incomplete execution evidence'; END IF;
  IF NEW.kind='FINAL' THEN
   IF EXISTS(SELECT 1 FROM "GradeQuestion" WHERE "jobId"=NEW.id AND "earnedMarks" IS NULL) THEN RAISE EXCEPTION 'Unscored final question'; END IF;
   SELECT greatest(0,sum("earnedMarks")) INTO expected FROM "GradeQuestion" WHERE "jobId"=NEW.id;
   IF NEW."totalMarks" IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Final score does not match evidence'; END IF;
  ELSIF NEW."totalMarks" IS NOT NULL THEN RAISE EXCEPTION 'Samples never earn final marks'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_grading_job BEFORE INSERT OR UPDATE OR DELETE ON "GradeJob" FOR EACH ROW EXECUTE FUNCTION guard_grading_job_fn();

CREATE FUNCTION guard_grading_question_fn() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE j "GradeJob"%ROWTYPE; a "Attempt"%ROWTYPE; i "AssessmentItem"%ROWTYPE; qv "QuestionVersion"%ROWTYPE; ans "AttemptAnswer"%ROWTYPE; cs "CodeSubmission"%ROWTYPE; v "AssessmentVersion"%ROWTYPE; expected numeric; correct boolean;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Grading evidence is retained'; END IF;
 SELECT * INTO j FROM "GradeJob" WHERE id=NEW."jobId" FOR UPDATE;
 IF j.state IN ('COMPLETED','CANCELLED') THEN RAISE EXCEPTION 'Terminal grading evidence is immutable'; END IF;
 SELECT * INTO a FROM "Attempt" WHERE id=j."attemptId";
 SELECT * INTO v FROM "AssessmentVersion" WHERE id=a."assessmentVersionId";
 SELECT * INTO i FROM "AssessmentItem" WHERE id=NEW."itemId";
 SELECT * INTO qv FROM "QuestionVersion" WHERE id=i."questionVersionId";
 IF i."assessmentVersionId"<>a."assessmentVersionId" OR NEW."maximumMarks"<>i.marks THEN RAISE EXCEPTION 'Grading item belongs to another version'; END IF;
 IF TG_OP='UPDATE' AND (NEW.id,NEW."jobId",NEW."itemId",NEW."optionId",NEW."codeSubmissionId",NEW."maximumMarks") IS DISTINCT FROM (OLD.id,OLD."jobId",OLD."itemId",OLD."optionId",OLD."codeSubmissionId",OLD."maximumMarks") THEN RAISE EXCEPTION 'Immutable grading inputs'; END IF;
 IF TG_OP='INSERT' THEN
  SELECT * INTO ans FROM "AttemptAnswer" WHERE "attemptId"=a.id AND "itemId"=i.id;
  IF (NEW."optionId",NEW."codeSubmissionId") IS DISTINCT FROM (ans."optionId",ans."codeSubmissionId") THEN RAISE EXCEPTION 'Only authoritative saved answers may be graded'; END IF;
  IF j.kind='SAMPLE' AND (qv.kind<>'CODING' OR NEW."codeSubmissionId" IS NULL OR j."requestKey"<>'sample:'||NEW."codeSubmissionId"::text OR j."maximumMarks"<>i.marks) THEN RAISE EXCEPTION 'Sample must bind one saved coding revision'; END IF;
 END IF;
 SELECT * INTO cs FROM "CodeSubmission" WHERE id=NEW."codeSubmissionId";
 IF j.kind='SAMPLE' AND NEW."earnedMarks" IS NOT NULL THEN RAISE EXCEPTION 'Samples are not graded'; END IF;
 IF j.kind='FINAL' AND NEW."earnedMarks" IS NOT NULL THEN
  IF qv.kind='MCQ' THEN
   SELECT "isCorrect" INTO correct FROM "MCQOption" WHERE id=NEW."optionId";
   expected:=CASE WHEN NEW."optionId" IS NULL THEN 0 WHEN correct THEN i.marks WHEN v."negativeMarking" THEN -i."negativePenalty" ELSE 0 END;
  ELSIF btrim(COALESCE(cs."sourceCode",''), E' \t\n\r\f'||chr(11))='' THEN expected:=0;
  ELSE
   IF NOT EXISTS(SELECT 1 FROM "GradeCase" WHERE "questionId"=NEW.id) OR EXISTS(SELECT 1 FROM "GradeCase" WHERE "questionId"=NEW.id AND state NOT IN ('PASSED','FAILED')) THEN RAISE EXCEPTION 'Coding evidence is incomplete'; END IF;
   SELECT round(i.marks*sum(CASE WHEN c.state='PASSED' THEN t.weight ELSE 0 END)/nullif(sum(t.weight),0),2) INTO expected FROM "GradeCase" c JOIN "QuestionTestCase" t ON t.id=c."testCaseId" WHERE c."questionId"=NEW.id;
  END IF;
  IF NEW."earnedMarks" IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Question score does not match evidence'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_grading_question BEFORE INSERT OR UPDATE OR DELETE ON "GradeQuestion" FOR EACH ROW EXECUTE FUNCTION guard_grading_question_fn();

CREATE FUNCTION guard_grading_case_fn() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE j "GradeJob"%ROWTYPE; q "GradeQuestion"%ROWTYPE; i "AssessmentItem"%ROWTYPE; t "QuestionTestCase"%ROWTYPE;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Execution evidence is retained'; END IF;
 SELECT * INTO q FROM "GradeQuestion" WHERE id=NEW."questionId";
 SELECT * INTO j FROM "GradeJob" WHERE id=q."jobId" FOR UPDATE;
 SELECT * INTO i FROM "AssessmentItem" WHERE id=q."itemId";
 SELECT * INTO t FROM "QuestionTestCase" WHERE id=NEW."testCaseId";
 IF j.state IN ('COMPLETED','CANCELLED') THEN RAISE EXCEPTION 'Terminal execution evidence is immutable'; END IF;
 IF t."questionVersionId"<>i."questionVersionId" OR t.visibility::text<>(CASE WHEN j.kind='SAMPLE' THEN 'SAMPLE' ELSE 'HIDDEN' END) OR (j.kind='FINAL' AND t.weight<=0) OR q."codeSubmissionId" IS NULL THEN RAISE EXCEPTION 'Invalid execution-case binding'; END IF;
 IF j.kind='FINAL' AND (NEW."actualOutput" IS NOT NULL OR NEW.diagnostic IS NOT NULL) THEN RAISE EXCEPTION 'Hidden execution output must remain ephemeral'; END IF;
 IF TG_OP='UPDATE' AND (OLD.state IN ('PASSED','FAILED') OR (NEW.id,NEW."questionId",NEW."testCaseId",NEW."createdAt") IS DISTINCT FROM (OLD.id,OLD."questionId",OLD."testCaseId",OLD."createdAt")) THEN RAISE EXCEPTION 'Resolved execution evidence is immutable'; END IF;
 IF NEW.state='PASSED' AND NEW."statusId" IS DISTINCT FROM 3 THEN RAISE EXCEPTION 'Passing requires successful execution'; END IF;
 IF NEW.state='FAILED' AND (NEW."statusId" IS NULL OR NEW."statusId"<3 OR NEW."statusId">12) THEN RAISE EXCEPTION 'Infrastructure failures cannot become incorrect answers'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_grading_case BEFORE INSERT OR UPDATE OR DELETE ON "GradeCase" FOR EACH ROW EXECUTE FUNCTION guard_grading_case_fn();
