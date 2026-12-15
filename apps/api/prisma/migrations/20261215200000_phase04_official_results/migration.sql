-- CreateEnum
CREATE TYPE "ResultStatus" AS ENUM ('FINALIZED', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "QualificationStatus" AS ENUM ('QUALIFIED', 'ELIMINATED', 'DISQUALIFIED', 'NOT_PARTICIPATED');

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "participantRankVisible" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "EventResult" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "rankingPolicyVersion" VARCHAR(32) NOT NULL DEFAULT 'v1',
    "qualificationCount" INTEGER NOT NULL,
    "maximumPossibleScore" INTEGER NOT NULL,
    "effectiveEndAt" TIMESTAMPTZ(3) NOT NULL,
    "finalizedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "ResultStatus" NOT NULL DEFAULT 'FINALIZED',
    "publishedAt" TIMESTAMPTZ(3),
    "publishedByAdminId" UUID,
    "integrityMetadata" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamResult" (
    "id" UUID NOT NULL,
    "eventResultId" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "teamId" UUID NOT NULL,
    "teamNameSnapshot" VARCHAR(120) NOT NULL,
    "teamCodeSnapshot" VARCHAR(64) NOT NULL,
    "finalRank" INTEGER,
    "finalScore" INTEGER NOT NULL,
    "solvedChallengeCount" INTEGER NOT NULL,
    "correctAttemptCount" INTEGER NOT NULL,
    "incorrectAttemptCount" INTEGER NOT NULL,
    "lastCorrectSolveAt" TIMESTAMPTZ(3),
    "lastCorrectSolveElapsedMs" INTEGER,
    "completedAt" TIMESTAMPTZ(3),
    "completionElapsedMs" INTEGER,
    "qualificationStatus" "QualificationStatus" NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeamResult_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EventResult_eventId_key" ON "EventResult"("eventId");

-- CreateIndex
CREATE UNIQUE INDEX "EventResult_eventId_id_key" ON "EventResult"("eventId", "id");

-- CreateIndex
CREATE INDEX "TeamResult_eventId_finalRank_idx" ON "TeamResult"("eventId", "finalRank");

-- CreateIndex
CREATE INDEX "TeamResult_eventId_qualificationStatus_idx" ON "TeamResult"("eventId", "qualificationStatus");

-- CreateIndex
CREATE UNIQUE INDEX "TeamResult_eventResultId_teamId_key" ON "TeamResult"("eventResultId", "teamId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamResult_eventId_teamId_key" ON "TeamResult"("eventId", "teamId");

-- AddForeignKey
ALTER TABLE "EventResult" ADD CONSTRAINT "EventResult_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventResult" ADD CONSTRAINT "EventResult_publishedByAdminId_fkey" FOREIGN KEY ("publishedByAdminId") REFERENCES "AdminUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamResult" ADD CONSTRAINT "TeamResult_eventId_eventResultId_fkey" FOREIGN KEY ("eventId", "eventResultId") REFERENCES "EventResult"("eventId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamResult" ADD CONSTRAINT "TeamResult_eventId_teamId_fkey" FOREIGN KEY ("eventId", "teamId") REFERENCES "Team"("eventId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
