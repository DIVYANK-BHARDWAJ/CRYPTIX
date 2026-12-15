-- DropForeignKey
ALTER TABLE "Solve" DROP CONSTRAINT "Solve_eventId_submissionId_fkey";

-- DropIndex
DROP INDEX "Solve_eventId_submissionId_key";

-- CreateIndex
CREATE UNIQUE INDEX "Solve_eventId_teamId_clueId_submissionId_key" ON "Solve"("eventId", "teamId", "clueId", "submissionId");

-- CreateIndex
CREATE UNIQUE INDEX "Submission_eventId_teamId_clueId_id_key" ON "Submission"("eventId", "teamId", "clueId", "id");

-- AddForeignKey
ALTER TABLE "Solve" ADD CONSTRAINT "Solve_eventId_teamId_clueId_submissionId_fkey" FOREIGN KEY ("eventId", "teamId", "clueId", "submissionId") REFERENCES "Submission"("eventId", "teamId", "clueId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
