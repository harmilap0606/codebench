CREATE OR REPLACE FUNCTION recruitlab_guard_published_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.state<>'DRAFT' OR NEW."publishedAt" IS NOT NULL THEN
   RAISE EXCEPTION 'Assessment versions must start as drafts' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
 END IF;
 IF OLD.state = 'PUBLISHED' THEN
  IF TG_OP='UPDATE'
   AND NEW."resultVisibility" IS DISTINCT FROM OLD."resultVisibility"
   AND (to_jsonb(NEW) - 'resultVisibility' - 'updatedAt') IS NOT DISTINCT FROM (to_jsonb(OLD) - 'resultVisibility' - 'updatedAt')
  THEN
   RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Published assessment is immutable' USING ERRCODE='23514';
 END IF;
 IF TG_OP='UPDATE' AND NEW.state='PUBLISHED' THEN
  IF NEW."publishedAt" IS NULL OR NOT EXISTS(
   SELECT 1 FROM "AssessmentValidation" v
   WHERE v."assessmentVersionId"=NEW.id AND v.revision=NEW.revision AND v.state='PASSED'
  ) THEN
   RAISE EXCEPTION 'Validated revision required' USING ERRCODE='23514';
  END IF;
  IF EXISTS(
   SELECT 1 FROM "AssessmentItem" i
   JOIN "QuestionVersion" q ON q.id=i."questionVersionId"
   WHERE i."assessmentVersionId"=NEW.id AND q.state<>'FROZEN'
  ) THEN
   RAISE EXCEPTION 'Questions must be frozen' USING ERRCODE='23514';
  END IF;
 END IF;
 IF TG_OP='DELETE' THEN
  RETURN OLD;
 END IF;
 RETURN NEW;
END $$;
