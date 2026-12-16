-- CreateEnum
CREATE TYPE "ClueReleaseStatus" AS ENUM ('LOCKED', 'RELEASED', 'CLOSED');

-- AlterTable
ALTER TABLE "Clue" ADD COLUMN     "closedAt" TIMESTAMPTZ(3),
ADD COLUMN     "closedByAdminId" UUID,
ADD COLUMN     "releaseStatus" "ClueReleaseStatus" NOT NULL DEFAULT 'LOCKED',
ADD COLUMN     "releasedAt" TIMESTAMPTZ(3),
ADD COLUMN     "releasedByAdminId" UUID;

-- AlterTable
ALTER TABLE "Solve" ADD COLUMN     "effectiveSolveDurationMs" INTEGER;

-- CreateIndex
CREATE INDEX "Clue_eventId_releaseStatus_order_idx" ON "Clue"("eventId", "releaseStatus", "order");

-- Enforce at most one RELEASED question per event at the PostgreSQL level
CREATE UNIQUE INDEX "Clue_eventId_single_released_idx" ON "Clue"("eventId") WHERE "releaseStatus" = 'RELEASED';
