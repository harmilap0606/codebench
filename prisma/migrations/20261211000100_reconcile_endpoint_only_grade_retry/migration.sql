CREATE OR REPLACE FUNCTION guard_grading_job_fn() RETURNS trigger LANGUAGE plpgsql AS $$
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
  IF OLD.state IN ('COMPLETED','CANCELLED')
   OR (NEW.id,NEW."attemptId",NEW.kind,NEW."requestKey",NEW."policyVersion",NEW."maximumMarks",NEW."createdAt") IS DISTINCT FROM (OLD.id,OLD."attemptId",OLD.kind,OLD."requestKey",OLD."policyVersion",OLD."maximumMarks",OLD."createdAt")
   OR (
    NEW."executionProfile" IS DISTINCT FROM OLD."executionProfile"
    AND NOT (
     OLD.state='UNAVAILABLE'
     AND NEW.state='QUEUED'
     AND jsonb_typeof(OLD."executionProfile")='object'
     AND jsonb_typeof(NEW."executionProfile")='object'
     AND jsonb_typeof(OLD."executionProfile"->'endpoint')='string'
     AND jsonb_typeof(NEW."executionProfile"->'endpoint')='string'
     AND OLD."executionProfile"->>'endpoint' IS DISTINCT FROM NEW."executionProfile"->>'endpoint'
     AND (OLD."executionProfile" - 'endpoint') IS NOT DISTINCT FROM (NEW."executionProfile" - 'endpoint')
    )
   )
  THEN RAISE EXCEPTION 'Immutable grading identity or terminal evidence'; END IF;
  IF NEW.attempts<OLD.attempts OR NEW.attempts>OLD.attempts+1 OR NEW.attempts>6 THEN RAISE EXCEPTION 'Invalid grading retry count'; END IF;
 END IF;
 IF NEW.state<>'COMPLETED' AND NEW."totalMarks" IS NOT NULL THEN RAISE EXCEPTION 'Incomplete jobs cannot have a score'; END IF;
 IF NEW.state='COMPLETED' THEN
  SELECT count(*) INTO n FROM "GradeQuestion" WHERE "jobId"=NEW.id;
  IF n<>(CASE WHEN NEW.kind='SAMPLE' THEN 1 ELSE (SELECT count(*) FROM "AssessmentItem" WHERE "assessmentVersionId"=a."assessmentVersionId") END) THEN RAISE EXCEPTION 'Incomplete grading question set'; END IF;
  IF EXISTS(SELECT 1 FROM "GradeQuestion" q JOIN "AssessmentItem" i ON i.id=q."itemId" JOIN "QuestionVersion" qv ON qv.id=i."questionVersionId" LEFT JOIN "CodeSubmission" cs ON cs.id=q."codeSubmissionId" WHERE q."jobId"=NEW.id AND qv.kind='CODING' AND btrim(COALESCE(cs."sourceCode",''), E' \t\n\r\f'||chr(11))<>'' AND ((SELECT count(*) FROM "GradeCase" c WHERE c."questionId"=q.id)<>(SELECT count(*) FROM "QuestionTestCase" t WHERE t."questionVersionId"=qv.id AND t.visibility::text=CASE WHEN NEW.kind='SAMPLE' THEN 'SAMPLE' ELSE 'HIDDEN' END) OR NOT EXISTS(SELECT 1 FROM "GradeCase" c WHERE c."questionId"=q.id) OR EXISTS(SELECT 1 FROM "GradeCase" c WHERE c."questionId"=q.id AND c.state NOT IN ('PASSED','FAILED')))) THEN RAISE EXCEPTION 'Incomplete execution evidence'; END IF;
  IF NEW.kind='FINAL' THEN
   IF EXISTS(SELECT 1 FROM "GradeQuestion" WHERE "jobId"=NEW.id AND "earnedMarks" IS NULL) THEN RAISE EXCEPTION 'Unscored final question'; END IF;
   IF (SELECT count(*) FROM "ProjectGradeResult" WHERE "jobId"=NEW.id)<>(SELECT count(*) FROM "ProjectAssessmentItem" WHERE "assessmentVersionId"=a."assessmentVersionId") THEN RAISE EXCEPTION 'Incomplete project grading set'; END IF;
   IF EXISTS(SELECT 1 FROM "ProjectGradeResult" WHERE "jobId"=NEW.id AND ("state"<>'COMPLETED' OR "earnedMarks" IS NULL)) THEN RAISE EXCEPTION 'Unscored final project'; END IF;
   SELECT greatest(
    0,
    COALESCE((SELECT sum("earnedMarks") FROM "GradeQuestion" WHERE "jobId"=NEW.id),0) +
    COALESCE((SELECT sum("earnedMarks") FROM "ProjectGradeResult" WHERE "jobId"=NEW.id),0)
   ) INTO expected;
   IF NEW."totalMarks" IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Final score does not match evidence'; END IF;
  ELSIF NEW."totalMarks" IS NOT NULL THEN RAISE EXCEPTION 'Samples never earn final marks'; END IF;
 END IF;
 RETURN NEW;
END $$;
