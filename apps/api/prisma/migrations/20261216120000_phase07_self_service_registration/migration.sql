-- CreateEnum
CREATE TYPE "RegistrationStatus" AS ENUM ('CLOSED', 'OPEN', 'FROZEN');

-- CreateEnum
CREATE TYPE "TeamMemberStatus" AS ENUM ('ACTIVE', 'REMOVED', 'DEACTIVATED');

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "maxRegisteredTeams" INTEGER,
ADD COLUMN     "maxTeamSize" INTEGER NOT NULL DEFAULT 4,
ADD COLUMN     "maxTotalParticipants" INTEGER,
ADD COLUMN     "minTeamSize" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "registrationStatus" "RegistrationStatus" NOT NULL DEFAULT 'CLOSED';

-- AlterTable
ALTER TABLE "Session" ADD COLUMN     "teamMemberId" UUID;

-- AlterTable
ALTER TABLE "Submission" ADD COLUMN     "submittedByMemberId" UUID;

-- AlterTable
ALTER TABLE "Team" ADD COLUMN     "inviteCodeCiphertext" TEXT,
ADD COLUMN     "inviteCodeHash" CHAR(64);

-- CreateTable
CREATE TABLE "TeamMember" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "teamId" UUID NOT NULL,
    "fullName" VARCHAR(120) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "status" "TeamMemberStatus" NOT NULL DEFAULT 'ACTIVE',
    "isCreator" BOOLEAN NOT NULL DEFAULT false,
    "registeredAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastLoginAt" TIMESTAMPTZ(3),
    "removedAt" TIMESTAMPTZ(3),
    "deactivatedAt" TIMESTAMPTZ(3),
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "TeamMember_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TeamMember_teamId_status_idx" ON "TeamMember"("teamId", "status");

-- CreateIndex
CREATE INDEX "TeamMember_email_idx" ON "TeamMember"("email");

-- CreateIndex
CREATE UNIQUE INDEX "TeamMember_eventId_email_key" ON "TeamMember"("eventId", "email");

-- CreateIndex
CREATE UNIQUE INDEX "TeamMember_eventId_id_key" ON "TeamMember"("eventId", "id");

-- CreateIndex
CREATE INDEX "Session_teamMemberId_revokedAt_expiresAt_idx" ON "Session"("teamMemberId", "revokedAt", "expiresAt");

-- CreateIndex
CREATE INDEX "Submission_submittedByMemberId_idx" ON "Submission"("submittedByMemberId");

-- CreateIndex
CREATE UNIQUE INDEX "Team_inviteCodeHash_key" ON "Team"("inviteCodeHash");

-- AddForeignKey
ALTER TABLE "Submission" ADD CONSTRAINT "Submission_submittedByMemberId_fkey" FOREIGN KEY ("submittedByMemberId") REFERENCES "TeamMember"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMember" ADD CONSTRAINT "TeamMember_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMember" ADD CONSTRAINT "TeamMember_eventId_teamId_fkey" FOREIGN KEY ("eventId", "teamId") REFERENCES "Team"("eventId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_teamMemberId_fkey" FOREIGN KEY ("teamMemberId") REFERENCES "TeamMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;
