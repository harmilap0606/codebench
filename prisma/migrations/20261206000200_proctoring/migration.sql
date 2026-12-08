ALTER TABLE "Attempt"
  ADD COLUMN "proctoringConsentAt" TIMESTAMPTZ(3),
  ADD COLUMN "proctoringCameraOptOut" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "ProctorEvent" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "attemptId" UUID NOT NULL,
  "type" VARCHAR(40) NOT NULL,
  "itemId" UUID,
  "durationMs" INTEGER,
  "count" INTEGER,
  "uaHash" CHAR(64),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProctorEvent_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ProctorEvent_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "Attempt"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "ProctorEvent_attemptId_createdAt_idx" ON "ProctorEvent"("attemptId", "createdAt");

CREATE TABLE "ProctorSnapshot" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "attemptId" UUID NOT NULL,
  "sequence" INTEGER NOT NULL,
  "data" BYTEA NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProctorSnapshot_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ProctorSnapshot_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "Attempt"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ProctorSnapshot_data_size" CHECK (octet_length("data") BETWEEN 100 AND 61440)
);
CREATE UNIQUE INDEX "ProctorSnapshot_attemptId_sequence_key" ON "ProctorSnapshot"("attemptId", "sequence");
CREATE INDEX "ProctorSnapshot_attemptId_createdAt_idx" ON "ProctorSnapshot"("attemptId", "createdAt");
