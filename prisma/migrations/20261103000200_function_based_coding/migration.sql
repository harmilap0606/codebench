CREATE TYPE "CodingExecutionMode" AS ENUM ('SCRIPT', 'FUNCTION');

ALTER TABLE "QuestionLanguage"
  ADD COLUMN "executionMode" "CodingExecutionMode" NOT NULL DEFAULT 'SCRIPT',
  ADD COLUMN "testHarnessCode" TEXT NOT NULL DEFAULT '',
  ADD CONSTRAINT "QuestionLanguage_function_harness"
  CHECK (
    "executionMode" <> 'FUNCTION'
    OR (
      length(btrim("starterCode")) > 0
      AND length(btrim("testHarnessCode")) > 0
    )
  );
