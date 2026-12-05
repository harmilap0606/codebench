CREATE TYPE "RecruiterAccessRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

CREATE TABLE "RecruiterAccessRequest" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "organizationName" VARCHAR(160) NOT NULL,
    "status" "RecruiterAccessRequestStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMPTZ(3),
    "reviewedById" UUID,

    CONSTRAINT "RecruiterAccessRequest_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "RecruiterAccessRequest_status_createdAt_idx" ON "RecruiterAccessRequest"("status", "createdAt");
CREATE INDEX "RecruiterAccessRequest_userId_createdAt_idx" ON "RecruiterAccessRequest"("userId", "createdAt");

ALTER TABLE "RecruiterAccessRequest"
    ADD CONSTRAINT "RecruiterAccessRequest_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RecruiterAccessRequest"
    ADD CONSTRAINT "RecruiterAccessRequest_reviewedById_fkey"
    FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
