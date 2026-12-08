CREATE TYPE "ProjectGradeState" AS ENUM ('PENDING', 'RUNNING', 'COMPLETED', 'UNAVAILABLE');

ALTER TABLE "ProjectGradeResult"
    ADD COLUMN "state" "ProjectGradeState" NOT NULL DEFAULT 'PENDING',
    ADD COLUMN "runnerJobId" VARCHAR(100),
    ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "errorCode" VARCHAR(100),
    ADD COLUMN "nextAttemptAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ADD COLUMN "leaseOwner" VARCHAR(80),
    ADD COLUMN "leaseUntil" TIMESTAMPTZ(3),
    ADD COLUMN "finishedAt" TIMESTAMPTZ(3),
    ADD COLUMN "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE INDEX "ProjectGradeResult_state_nextAttemptAt_leaseUntil_idx"
    ON "ProjectGradeResult"("state", "nextAttemptAt", "leaseUntil");
