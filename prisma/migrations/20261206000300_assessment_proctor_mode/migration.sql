CREATE TYPE "ProctorMode" AS ENUM ('OFF', 'BASIC', 'CAMERA', 'CAMERA_SCREEN');

ALTER TABLE "AssessmentVersion"
  ADD COLUMN "proctorMode" "ProctorMode" NOT NULL DEFAULT 'CAMERA';
