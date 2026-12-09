ALTER TABLE "AssessmentVersion"
  ALTER COLUMN "proctorMode" SET DEFAULT 'CAMERA_SCREEN';

UPDATE "AssessmentVersion"
SET "proctorMode" = 'CAMERA_SCREEN'
WHERE "state" = 'DRAFT';
