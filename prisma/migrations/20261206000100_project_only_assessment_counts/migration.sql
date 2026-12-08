ALTER TABLE "AssessmentVersion" DROP CONSTRAINT "AssessmentVersion_valid_counts";

ALTER TABLE "AssessmentVersion" ADD CONSTRAINT "AssessmentVersion_valid_counts"
  CHECK (
    "revision" > 0
    AND "version" > 0
    AND "durationMinutes" BETWEEN 1 AND 240
    AND "targetMarks" > 0
    AND "attemptLimit" = 1
    AND "desiredMcqCount" >= 0
    AND "desiredCodingCount" >= 0
    AND "desiredMcqCount" + "desiredCodingCount" BETWEEN 0 AND 20
  );
