-- CreateEnum
CREATE TYPE "AuditActorType" AS ENUM ('ADMIN', 'SYSTEM');

-- AlterTable
ALTER TABLE "AdminAuditLog" ADD COLUMN     "actorType" "AuditActorType" NOT NULL DEFAULT 'ADMIN',
ADD COLUMN     "correlationId" VARCHAR(128),
ALTER COLUMN "adminId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "AdminUser" DROP COLUMN "role";

-- AlterTable
ALTER TABLE "Clue" ADD COLUMN     "answersUpdatedAt" TIMESTAMPTZ(3),
ADD COLUMN     "organizerNotes" TEXT;

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "finalizedAt" TIMESTAMPTZ(3),
ADD COLUMN     "participantInstructions" TEXT,
ADD COLUMN     "qualificationCount" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "Team" ADD COLUMN     "captainName" VARCHAR(120),
ADD COLUMN     "disqualifiedAt" TIMESTAMPTZ(3),
ADD COLUMN     "disqualifiedReason" TEXT,
ADD COLUMN     "externalRef" VARCHAR(120),
ADD COLUMN     "participantCount" INTEGER;

-- DropEnum
DROP TYPE "AdminRole";

-- CreateIndex
CREATE INDEX "AdminAuditLog_action_occurredAt_idx" ON "AdminAuditLog"("action", "occurredAt" DESC);

-- CreateIndex
CREATE INDEX "Event_status_endsAt_idx" ON "Event"("status", "endsAt");

-- CreateIndex
CREATE INDEX "Team_eventId_lastActiveAt_idx" ON "Team"("eventId", "lastActiveAt");

-- Single active competition policy (at most one LIVE or PAUSED event)
CREATE UNIQUE INDEX "Event_single_active_competition_idx" ON "Event" ((1)) WHERE "status" IN ('LIVE', 'PAUSED');

-- Unambiguous AdminAuditLog actor attribution (ADMIN or SYSTEM)
ALTER TABLE "AdminAuditLog" ADD CONSTRAINT "AdminAuditLog_actor_check" CHECK (
  ("actorType" = 'ADMIN' AND "adminId" IS NOT NULL) OR
  ("actorType" = 'SYSTEM' AND "adminId" IS NULL)
);