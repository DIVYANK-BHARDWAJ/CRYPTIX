-- CreateEnum
CREATE TYPE "AnswerFieldInputType" AS ENUM ('TEXT', 'IDENTIFIER', 'INTEGER', 'CURRENCY', 'DECIMAL', 'PERCENTAGE', 'IDENTIFIER_SET');

-- CreateEnum
CREATE TYPE "AnswerFieldValidationType" AS ENUM ('EXACT_TEXT', 'CASE_INSENSITIVE_IDENTIFIER', 'INTEGER', 'CURRENCY', 'FIXED_DECIMAL', 'PERCENTAGE', 'UNORDERED_SET', 'ACCEPTED_REPRESENTATIONS');

-- CreateEnum
CREATE TYPE "ResourceVerificationStatus" AS ENUM ('PENDING', 'VERIFIED', 'FAILED');

-- CreateEnum
CREATE TYPE "ContentGenerationJobStatus" AS ENUM ('PENDING', 'RUNNING', 'COMPLETED', 'FAILED');

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "contentVersion" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "submissionCooldownSeconds" INTEGER NOT NULL DEFAULT 3;

-- AlterTable
ALTER TABLE "Submission" ADD COLUMN     "submittedAnswersJson" JSONB,
ADD COLUMN     "variantId" UUID;

-- AlterTable
ALTER TABLE "Team" ADD COLUMN     "lastIncorrectSubmissionAt" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "ChallengeAnswerField" (
    "id" UUID NOT NULL,
    "clueId" UUID NOT NULL,
    "fieldKey" VARCHAR(64) NOT NULL,
    "label" VARCHAR(160) NOT NULL,
    "inputType" "AnswerFieldInputType" NOT NULL DEFAULT 'TEXT',
    "validationType" "AnswerFieldValidationType" NOT NULL DEFAULT 'CASE_INSENSITIVE_IDENTIFIER',
    "displayOrder" INTEGER NOT NULL,
    "required" BOOLEAN NOT NULL DEFAULT true,
    "unit" VARCHAR(32),
    "roundingHint" VARCHAR(160),
    "validationConfig" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ChallengeAnswerField_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChallengeVariant" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "teamId" UUID NOT NULL,
    "clueId" UUID NOT NULL,
    "contentVersion" INTEGER NOT NULL DEFAULT 1,
    "questionTextOverride" TEXT,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "verificationMetadata" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ChallengeVariant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VariantAnswerField" (
    "id" UUID NOT NULL,
    "variantId" UUID NOT NULL,
    "fieldKey" VARCHAR(64) NOT NULL,
    "validatorVersion" INTEGER NOT NULL DEFAULT 1,
    "answerDigest" VARCHAR(128) NOT NULL,
    "acceptedDigests" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VariantAnswerField_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VariantResource" (
    "id" UUID NOT NULL,
    "variantId" UUID NOT NULL,
    "displayName" VARCHAR(200) NOT NULL,
    "originalFileName" VARCHAR(255) NOT NULL,
    "storageKey" VARCHAR(512) NOT NULL,
    "mimeType" VARCHAR(128) NOT NULL,
    "fileSizeBytes" INTEGER NOT NULL,
    "sha256Checksum" CHAR(64) NOT NULL,
    "resourceVersion" INTEGER NOT NULL DEFAULT 1,
    "verificationStatus" "ResourceVerificationStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "VariantResource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContentGenerationJob" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "contentVersion" INTEGER NOT NULL DEFAULT 1,
    "status" "ContentGenerationJobStatus" NOT NULL DEFAULT 'PENDING',
    "totalTeams" INTEGER NOT NULL DEFAULT 0,
    "completedVariants" INTEGER NOT NULL DEFAULT 0,
    "failedVariants" INTEGER NOT NULL DEFAULT 0,
    "errorSummary" TEXT,
    "startedAt" TIMESTAMPTZ(3),
    "completedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ContentGenerationJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ChallengeAnswerField_clueId_idx" ON "ChallengeAnswerField"("clueId");

-- CreateIndex
CREATE UNIQUE INDEX "ChallengeAnswerField_clueId_fieldKey_key" ON "ChallengeAnswerField"("clueId", "fieldKey");

-- CreateIndex
CREATE UNIQUE INDEX "ChallengeAnswerField_clueId_displayOrder_key" ON "ChallengeAnswerField"("clueId", "displayOrder");

-- CreateIndex
CREATE INDEX "ChallengeVariant_eventId_contentVersion_idx" ON "ChallengeVariant"("eventId", "contentVersion");

-- CreateIndex
CREATE UNIQUE INDEX "ChallengeVariant_teamId_clueId_key" ON "ChallengeVariant"("teamId", "clueId");

-- CreateIndex
CREATE UNIQUE INDEX "ChallengeVariant_eventId_teamId_clueId_key" ON "ChallengeVariant"("eventId", "teamId", "clueId");

-- CreateIndex
CREATE UNIQUE INDEX "ChallengeVariant_eventId_id_key" ON "ChallengeVariant"("eventId", "id");

-- CreateIndex
CREATE INDEX "VariantAnswerField_variantId_idx" ON "VariantAnswerField"("variantId");

-- CreateIndex
CREATE UNIQUE INDEX "VariantAnswerField_variantId_fieldKey_key" ON "VariantAnswerField"("variantId", "fieldKey");

-- CreateIndex
CREATE UNIQUE INDEX "VariantResource_storageKey_key" ON "VariantResource"("storageKey");

-- CreateIndex
CREATE INDEX "VariantResource_variantId_idx" ON "VariantResource"("variantId");

-- CreateIndex
CREATE UNIQUE INDEX "VariantResource_variantId_originalFileName_key" ON "VariantResource"("variantId", "originalFileName");

-- CreateIndex
CREATE INDEX "ContentGenerationJob_eventId_createdAt_idx" ON "ContentGenerationJob"("eventId", "createdAt" DESC);

-- AddForeignKey
ALTER TABLE "Submission" ADD CONSTRAINT "Submission_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ChallengeVariant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChallengeAnswerField" ADD CONSTRAINT "ChallengeAnswerField_clueId_fkey" FOREIGN KEY ("clueId") REFERENCES "Clue"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChallengeVariant" ADD CONSTRAINT "ChallengeVariant_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChallengeVariant" ADD CONSTRAINT "ChallengeVariant_eventId_teamId_fkey" FOREIGN KEY ("eventId", "teamId") REFERENCES "Team"("eventId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChallengeVariant" ADD CONSTRAINT "ChallengeVariant_eventId_clueId_fkey" FOREIGN KEY ("eventId", "clueId") REFERENCES "Clue"("eventId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VariantAnswerField" ADD CONSTRAINT "VariantAnswerField_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ChallengeVariant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VariantResource" ADD CONSTRAINT "VariantResource_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ChallengeVariant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentGenerationJob" ADD CONSTRAINT "ContentGenerationJob_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

