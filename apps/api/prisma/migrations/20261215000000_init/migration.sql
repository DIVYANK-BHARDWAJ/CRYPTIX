-- CreateEnum
CREATE TYPE "EventStatus" AS ENUM ('DRAFT', 'READY', 'LIVE', 'PAUSED', 'FINISHED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "TeamStatus" AS ENUM ('REGISTERED', 'ACTIVE', 'COMPLETED', 'EXPIRED', 'DISQUALIFIED');

-- CreateEnum
CREATE TYPE "ClueDifficulty" AS ENUM ('EASY', 'MEDIUM', 'HARD', 'EXPERT');

-- CreateEnum
CREATE TYPE "ClueStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "AnswerNormalizationMode" AS ENUM ('EXACT', 'CASE_INSENSITIVE', 'TRIM_CASE_INSENSITIVE', 'ALPHANUMERIC_UPPER');

-- CreateEnum
CREATE TYPE "SubmissionResultStatus" AS ENUM ('CORRECT', 'INCORRECT', 'REJECTED_EVENT_NOT_LIVE', 'REJECTED_EVENT_EXPIRED', 'REJECTED_TEAM_INELIGIBLE', 'REJECTED_STALE_CLUE');

-- CreateEnum
CREATE TYPE "AdminRole" AS ENUM ('SUPER_ADMIN', 'EVENT_ADMIN', 'VIEWER');

-- CreateEnum
CREATE TYPE "SessionSubjectType" AS ENUM ('TEAM', 'ADMIN');

-- CreateTable
CREATE TABLE "Event" (
    "id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "description" TEXT,
    "status" "EventStatus" NOT NULL DEFAULT 'DRAFT',
    "durationSeconds" INTEGER NOT NULL DEFAULT 3600,
    "expectedClueCount" INTEGER NOT NULL DEFAULT 10,
    "startedAt" TIMESTAMPTZ(3),
    "endsAt" TIMESTAMPTZ(3),
    "pausedAt" TIMESTAMPTZ(3),
    "completedAt" TIMESTAMPTZ(3),
    "totalPausedMilliseconds" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "Event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Team" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "teamName" VARCHAR(120) NOT NULL,
    "teamCode" VARCHAR(64) NOT NULL,
    "credentialHash" TEXT NOT NULL,
    "currentClueOrder" INTEGER NOT NULL DEFAULT 1,
    "score" INTEGER NOT NULL DEFAULT 0,
    "startedAt" TIMESTAMPTZ(3),
    "completedAt" TIMESTAMPTZ(3),
    "lastActiveAt" TIMESTAMPTZ(3),
    "status" "TeamStatus" NOT NULL DEFAULT 'REGISTERED',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Team_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Clue" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "order" INTEGER NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "questionText" TEXT NOT NULL,
    "difficulty" "ClueDifficulty" NOT NULL DEFAULT 'MEDIUM',
    "points" INTEGER NOT NULL DEFAULT 100,
    "answerNormalizationMode" "AnswerNormalizationMode" NOT NULL DEFAULT 'TRIM_CASE_INSENSITIVE',
    "status" "ClueStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Clue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClueAnswer" (
    "id" UUID NOT NULL,
    "clueId" UUID NOT NULL,
    "answerDigest" VARCHAR(128) NOT NULL,
    "normalizationMode" "AnswerNormalizationMode" NOT NULL DEFAULT 'TRIM_CASE_INSENSITIVE',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClueAnswer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Resource" (
    "id" UUID NOT NULL,
    "clueId" UUID NOT NULL,
    "displayName" VARCHAR(200) NOT NULL,
    "originalFileName" VARCHAR(255) NOT NULL,
    "storageKey" VARCHAR(512) NOT NULL,
    "mimeType" VARCHAR(128) NOT NULL,
    "fileSizeBytes" INTEGER NOT NULL,
    "sha256Checksum" CHAR(64) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Resource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Submission" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "teamId" UUID NOT NULL,
    "clueId" UUID NOT NULL,
    "requestId" VARCHAR(128) NOT NULL,
    "submittedAnswer" TEXT NOT NULL,
    "normalizedAnswer" TEXT NOT NULL,
    "isCorrect" BOOLEAN NOT NULL,
    "resultStatus" "SubmissionResultStatus" NOT NULL,
    "submittedAt" TIMESTAMPTZ(3) NOT NULL,
    "elapsedMilliseconds" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Submission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Solve" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "teamId" UUID NOT NULL,
    "clueId" UUID NOT NULL,
    "submissionId" UUID NOT NULL,
    "awardedPoints" INTEGER NOT NULL,
    "firstCorrectAt" TIMESTAMPTZ(3) NOT NULL,
    "elapsedMilliseconds" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Solve_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventPause" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "pausedAt" TIMESTAMPTZ(3) NOT NULL,
    "resumedAt" TIMESTAMPTZ(3),
    "pausedBy" UUID NOT NULL,
    "resumedBy" UUID,
    "reason" TEXT,

    CONSTRAINT "EventPause_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminUser" (
    "id" UUID NOT NULL,
    "username" VARCHAR(80) NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "AdminRole" NOT NULL DEFAULT 'EVENT_ADMIN',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastLoginAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AdminUser_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" UUID NOT NULL,
    "subjectType" "SessionSubjectType" NOT NULL,
    "teamId" UUID,
    "adminId" UUID,
    "tokenHash" CHAR(64) NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "revokedAt" TIMESTAMPTZ(3),
    "ipAddress" VARCHAR(64),
    "userAgent" VARCHAR(512),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminAuditLog" (
    "id" UUID NOT NULL,
    "adminId" UUID NOT NULL,
    "eventId" UUID,
    "action" VARCHAR(120) NOT NULL,
    "targetType" VARCHAR(80) NOT NULL,
    "targetId" VARCHAR(128),
    "changes" JSONB,
    "reason" TEXT,
    "occurredAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Event_status_idx" ON "Event"("status");

-- CreateIndex
CREATE INDEX "Event_createdAt_idx" ON "Event"("createdAt" DESC);

-- CreateIndex
CREATE INDEX "Team_teamCode_idx" ON "Team"("teamCode");

-- CreateIndex
CREATE INDEX "Team_eventId_status_idx" ON "Team"("eventId", "status");

-- CreateIndex
CREATE INDEX "Team_eventId_currentClueOrder_idx" ON "Team"("eventId", "currentClueOrder");

-- CreateIndex
CREATE INDEX "Team_eventId_score_completedAt_idx" ON "Team"("eventId", "score" DESC, "completedAt" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "Team_eventId_teamCode_key" ON "Team"("eventId", "teamCode");

-- CreateIndex
CREATE UNIQUE INDEX "Team_eventId_id_key" ON "Team"("eventId", "id");

-- CreateIndex
CREATE INDEX "Clue_eventId_status_order_idx" ON "Clue"("eventId", "status", "order");

-- CreateIndex
CREATE UNIQUE INDEX "Clue_eventId_order_key" ON "Clue"("eventId", "order");

-- CreateIndex
CREATE UNIQUE INDEX "Clue_eventId_id_key" ON "Clue"("eventId", "id");

-- CreateIndex
CREATE INDEX "ClueAnswer_clueId_idx" ON "ClueAnswer"("clueId");

-- CreateIndex
CREATE UNIQUE INDEX "ClueAnswer_clueId_answerDigest_normalizationMode_key" ON "ClueAnswer"("clueId", "answerDigest", "normalizationMode");

-- CreateIndex
CREATE UNIQUE INDEX "Resource_storageKey_key" ON "Resource"("storageKey");

-- CreateIndex
CREATE INDEX "Resource_clueId_idx" ON "Resource"("clueId");

-- CreateIndex
CREATE INDEX "Submission_eventId_teamId_submittedAt_idx" ON "Submission"("eventId", "teamId", "submittedAt" DESC);

-- CreateIndex
CREATE INDEX "Submission_eventId_clueId_isCorrect_idx" ON "Submission"("eventId", "clueId", "isCorrect");

-- CreateIndex
CREATE UNIQUE INDEX "Submission_teamId_requestId_key" ON "Submission"("teamId", "requestId");

-- CreateIndex
CREATE UNIQUE INDEX "Submission_eventId_id_key" ON "Submission"("eventId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Solve_submissionId_key" ON "Solve"("submissionId");

-- CreateIndex
CREATE INDEX "Solve_eventId_teamId_idx" ON "Solve"("eventId", "teamId");

-- CreateIndex
CREATE INDEX "Solve_eventId_elapsedMilliseconds_firstCorrectAt_idx" ON "Solve"("eventId", "elapsedMilliseconds", "firstCorrectAt");

-- CreateIndex
CREATE UNIQUE INDEX "Solve_teamId_clueId_key" ON "Solve"("teamId", "clueId");

-- CreateIndex
CREATE UNIQUE INDEX "Solve_eventId_submissionId_key" ON "Solve"("eventId", "submissionId");

-- CreateIndex
CREATE INDEX "EventPause_eventId_pausedAt_idx" ON "EventPause"("eventId", "pausedAt");

-- CreateIndex
CREATE UNIQUE INDEX "AdminUser_username_key" ON "AdminUser"("username");

-- CreateIndex
CREATE UNIQUE INDEX "Session_tokenHash_key" ON "Session"("tokenHash");

-- CreateIndex
CREATE INDEX "Session_teamId_revokedAt_expiresAt_idx" ON "Session"("teamId", "revokedAt", "expiresAt");

-- CreateIndex
CREATE INDEX "Session_adminId_revokedAt_expiresAt_idx" ON "Session"("adminId", "revokedAt", "expiresAt");

-- CreateIndex
CREATE INDEX "AdminAuditLog_eventId_occurredAt_idx" ON "AdminAuditLog"("eventId", "occurredAt" DESC);

-- CreateIndex
CREATE INDEX "AdminAuditLog_adminId_occurredAt_idx" ON "AdminAuditLog"("adminId", "occurredAt" DESC);

-- AddForeignKey
ALTER TABLE "Team" ADD CONSTRAINT "Team_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Clue" ADD CONSTRAINT "Clue_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClueAnswer" ADD CONSTRAINT "ClueAnswer_clueId_fkey" FOREIGN KEY ("clueId") REFERENCES "Clue"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Resource" ADD CONSTRAINT "Resource_clueId_fkey" FOREIGN KEY ("clueId") REFERENCES "Clue"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Submission" ADD CONSTRAINT "Submission_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Submission" ADD CONSTRAINT "Submission_eventId_teamId_fkey" FOREIGN KEY ("eventId", "teamId") REFERENCES "Team"("eventId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Submission" ADD CONSTRAINT "Submission_eventId_clueId_fkey" FOREIGN KEY ("eventId", "clueId") REFERENCES "Clue"("eventId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Solve" ADD CONSTRAINT "Solve_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Solve" ADD CONSTRAINT "Solve_eventId_teamId_fkey" FOREIGN KEY ("eventId", "teamId") REFERENCES "Team"("eventId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Solve" ADD CONSTRAINT "Solve_eventId_clueId_fkey" FOREIGN KEY ("eventId", "clueId") REFERENCES "Clue"("eventId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Solve" ADD CONSTRAINT "Solve_eventId_submissionId_fkey" FOREIGN KEY ("eventId", "submissionId") REFERENCES "Submission"("eventId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventPause" ADD CONSTRAINT "EventPause_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventPause" ADD CONSTRAINT "EventPause_pausedBy_fkey" FOREIGN KEY ("pausedBy") REFERENCES "AdminUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventPause" ADD CONSTRAINT "EventPause_resumedBy_fkey" FOREIGN KEY ("resumedBy") REFERENCES "AdminUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "AdminUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdminAuditLog" ADD CONSTRAINT "AdminAuditLog_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "AdminUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdminAuditLog" ADD CONSTRAINT "AdminAuditLog_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Enforce unambiguous Session subject identity
ALTER TABLE "Session" ADD CONSTRAINT "Session_subject_identity_check" CHECK (("subjectType" = 'TEAM' AND "teamId" IS NOT NULL AND "adminId" IS NULL) OR ("subjectType" = 'ADMIN' AND "adminId" IS NOT NULL AND "teamId" IS NULL));
