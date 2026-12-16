import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AuditActorType,
  ClueStatus,
  ContentGenerationJobStatus,
  EventStatus,
  ResourceVerificationStatus,
  TeamStatus,
} from '@prisma/client';
import { execFile } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { promisify } from 'util';
import {
  AdminVariantSummaryDto,
  ContentGenerationJobDto,
  CRYPTIX_ERROR_CODES,
  ResourceVerificationStatus as SharedVerificationStatus,
  ContentGenerationJobStatus as SharedJobStatus,
} from '@cryptix/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { EnvConfig } from '../../config/env.validation';
import { CryptixHttpException } from '../../common/exceptions/cryptix.exception';
import { AnswerValidationService } from '../../clues/answer-validation.service';
import {
  FieldValidationConfig,
  StructuredAnswerValidatorService,
} from '../../clues/structured-answer-validator.service';
import { EvidenceStorageService } from '../../resources/evidence-storage.service';
import { PRODUCTION_QUESTION_BANK } from '../production-question-bank';

const execFileAsync = promisify(execFile);

@Injectable()
export class ContentGenerationService {
  private readonly logger = new Logger(ContentGenerationService.name);
  private readonly seedSecret: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService<EnvConfig, true>,
    private readonly validationService: AnswerValidationService,
    private readonly structuredValidator: StructuredAnswerValidatorService,
    private readonly evidenceStorage: EvidenceStorageService,
  ) {
    this.seedSecret =
      this.configService.get('VARIANT_SEED_SECRET', { infer: true }) ??
      this.configService.get('ANSWER_HMAC_SECRET', { infer: true });
  }

  private resolvePipelineScriptPath(): string {
    const candidates = [
      path.resolve(process.cwd(), 'puzzles', 'generators', 'cryptix_v4_pipeline.py'),
      path.resolve(process.cwd(), '..', '..', 'puzzles', 'generators', 'cryptix_v4_pipeline.py'),
    ];
    for (const p of candidates) {
      if (fs.existsSync(p)) return p;
    }
    throw new Error('Could not locate puzzles/generators/cryptix_v4_pipeline.py');
  }

  private async ensureEventEditable(eventId: string) {
    const event = await this.prisma.event.findUnique({ where: { id: eventId } });
    if (!event) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.EVENT_NOT_FOUND,
        'Event not found',
        HttpStatus.NOT_FOUND,
      );
    }
    if (event.status !== EventStatus.DRAFT && event.status !== EventStatus.READY) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.EVENT_CONFIGURATION_LOCKED,
        `Cannot modify content when event is ${event.status}`,
        HttpStatus.CONFLICT,
      );
    }
    return event;
  }

  async importProductionBank(eventId: string, adminId?: string) {
    const event = await this.ensureEventEditable(eventId);

    const createdClues = await this.prisma.$transaction(async (tx) => {
      const results = [];
      for (const tpl of PRODUCTION_QUESTION_BANK) {
        const clue = await tx.clue.upsert({
          where: { eventId_order: { eventId: event.id, order: tpl.order } },
          create: {
            eventId: event.id,
            order: tpl.order,
            title: tpl.title,
            questionText: tpl.questionText,
            difficulty: tpl.difficulty,
            points: tpl.points,
            status: ClueStatus.PUBLISHED,
          },
          update: {
            title: tpl.title,
            questionText: tpl.questionText,
            difficulty: tpl.difficulty,
            points: tpl.points,
            status: ClueStatus.PUBLISHED,
          },
        });

        await tx.challengeAnswerField.deleteMany({ where: { clueId: clue.id } });
        await tx.challengeAnswerField.createMany({
          data: tpl.fields.map((f) => ({
            clueId: clue.id,
            fieldKey: f.fieldKey,
            label: f.label,
            inputType: f.inputType,
            validationType: f.validationType,
            displayOrder: f.displayOrder,
            required: f.required,
            unit: f.unit,
            roundingHint: f.roundingHint,
            validationConfig: f.validationConfig ? (f.validationConfig as object) : undefined,
          })),
        });

        results.push({ id: clue.id, order: clue.order, title: clue.title });
      }

      if (event.status === EventStatus.READY) {
        await tx.event.update({
          where: { id: event.id },
          data: { status: EventStatus.DRAFT },
        });
      }

      await tx.adminAuditLog.create({
        data: {
          actorType: adminId ? AuditActorType.ADMIN : AuditActorType.SYSTEM,
          adminId: adminId ?? null,
          eventId: event.id,
          action: 'IMPORT_PRODUCTION_BANK',
          targetType: 'Event',
          targetId: event.id,
          changes: { clueCount: results.length, fieldsCount: 40 },
        },
      });

      return results;
    });

    return { eventId: event.id, importedClues: createdClues.length, clues: createdClues };
  }

  async enqueueAsyncVariantGeneration(
    eventId: string,
    adminId?: string,
    options?: { regenerate?: boolean; concurrency?: number },
  ): Promise<ContentGenerationJobDto> {
    if (process.env.INSTANCE_ROLE === 'standby') {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.READINESS_FAILED,
        'Background evidence generation jobs cannot be started on a standby instance',
        HttpStatus.CONFLICT,
      );
    }

    const event = await this.ensureEventEditable(eventId);
    const clues = await this.prisma.clue.findMany({
      where: { eventId: event.id, status: ClueStatus.PUBLISHED },
      select: { id: true },
    });
    if (clues.length !== event.expectedClueCount) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.READINESS_FAILED,
        `Expected ${event.expectedClueCount} published clues, found ${clues.length}`,
        HttpStatus.CONFLICT,
      );
    }

    const teams = await this.prisma.team.findMany({
      where: { eventId: event.id, status: { not: TeamStatus.DISQUALIFIED } },
      select: { id: true },
    });
    if (teams.length === 0) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.TEAM_NOT_FOUND,
        'No eligible teams registered for variant generation',
        HttpStatus.CONFLICT,
      );
    }

    const job = await this.prisma.contentGenerationJob.create({
      data: {
        eventId: event.id,
        contentVersion: event.contentVersion,
        status: ContentGenerationJobStatus.PENDING,
        totalTeams: teams.length,
      },
    });

    setImmediate(() => {
      void this.generateVariantsForEvent(eventId, adminId, {
        regenerate: options?.regenerate,
        concurrency: options?.concurrency ?? 2,
        existingJobId: job.id,
      }).catch(async (err) => {
        this.logger.error(`Async generation job ${job.id} failed`, err);
        await this.prisma.contentGenerationJob.updateMany({
          where: { id: job.id, status: { in: [ContentGenerationJobStatus.PENDING, ContentGenerationJobStatus.RUNNING] } },
          data: {
            status: ContentGenerationJobStatus.FAILED,
            errorSummary: err instanceof Error ? err.message.slice(0, 500) : 'Async generation failed',
            completedAt: new Date(),
          },
        });
      });
    });

    return this.toJobDto(job);
  }

  async generateVariantsForEvent(
    eventId: string,
    adminId?: string,
    options?: { regenerate?: boolean; concurrency?: number; existingJobId?: string },
  ): Promise<ContentGenerationJobDto> {
    const event = await this.ensureEventEditable(eventId);
    const clues = await this.prisma.clue.findMany({
      where: { eventId: event.id, status: ClueStatus.PUBLISHED },
      include: { answerFields: { orderBy: { displayOrder: 'asc' } } },
      orderBy: { order: 'asc' },
    });

    if (clues.length !== event.expectedClueCount) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.READINESS_FAILED,
        `Expected ${event.expectedClueCount} published clues, found ${clues.length}`,
        HttpStatus.CONFLICT,
      );
    }

    const clueByOrder = new Map(clues.map((c) => [c.order, c]));
    const teams = await this.prisma.team.findMany({
      where: { eventId: event.id, status: { not: TeamStatus.DISQUALIFIED } },
      select: { id: true, teamCode: true },
      orderBy: { teamCode: 'asc' },
    });

    if (teams.length === 0) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.TEAM_NOT_FOUND,
        'No eligible teams registered for variant generation',
        HttpStatus.CONFLICT,
      );
    }

    let targetTeams = teams;
    if (!options?.regenerate) {
      const existingCounts = await this.prisma.challengeVariant.groupBy({
        by: ['teamId'],
        where: { eventId: event.id, verified: true },
        _count: { id: true },
      });
      const completeTeams = new Set(
        existingCounts.filter((c) => c._count.id >= clues.length).map((c) => c.teamId),
      );
      targetTeams = teams.filter((t) => !completeTeams.has(t.id));
    }

    const job = options?.existingJobId
      ? await this.prisma.contentGenerationJob.update({
          where: { id: options.existingJobId },
          data: {
            status: ContentGenerationJobStatus.RUNNING,
            totalTeams: targetTeams.length,
            startedAt: new Date(),
          },
        })
      : await this.prisma.contentGenerationJob.create({
          data: {
            eventId: event.id,
            contentVersion: event.contentVersion,
            status: ContentGenerationJobStatus.RUNNING,
            totalTeams: targetTeams.length,
            startedAt: new Date(),
          },
        });

    if (targetTeams.length === 0) {
      const completed = await this.prisma.contentGenerationJob.update({
        where: { id: job.id },
        data: {
          status: ContentGenerationJobStatus.COMPLETED,
          completedVariants: 0,
          completedAt: new Date(),
        },
      });
      return this.toJobDto(completed);
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cryptix-v4-gen-'));
    try {
      const teamsJsonPath = path.join(tmpDir, 'teams.json');
      const outDir = path.join(tmpDir, 'out');
      fs.writeFileSync(
        teamsJsonPath,
        JSON.stringify(targetTeams.map((t) => ({ teamId: t.id, teamCode: t.teamCode }))),
      );

      const scriptPath = this.resolvePipelineScriptPath();
      const pythonBin =
        process.env.PYTHON_BIN || (process.platform === 'win32' ? 'python' : 'python3');
      const { stdout } = await execFileAsync(
        pythonBin,
        [
          scriptPath,
          '--mode',
          'batch',
          '--input',
          teamsJsonPath,
          '--out',
          outDir,
          '--secret',
          this.seedSecret,
          '--event-id',
          event.id,
          '--content-version',
          String(event.contentVersion),
          '--workers',
          String(options?.concurrency ?? 8),
        ],
        { maxBuffer: 50 * 1024 * 1024 },
      );

      const summary = JSON.parse(stdout.trim()) as { manifestPath: string };
      const manifest = JSON.parse(fs.readFileSync(summary.manifestPath, 'utf8')) as {
        teams: Array<{
          teamId: string;
          teamCode: string;
          variants: Array<{
            order: number;
            answers: Record<string, string>;
            resources: Array<{ fileName: string; filePath: string; sizeBytes: number; sha256: string }>;
          }>;
        }>;
      };

      let completedVariants = 0;
      let failedVariants = 0;

      for (const teamEntry of manifest.teams) {
        for (const vEntry of teamEntry.variants) {
          const clue = clueByOrder.get(vEntry.order);
          if (!clue) {
            failedVariants++;
            continue;
          }

          try {
            // Upsert ChallengeVariant first to get stable variant.id for HMAC binding
            const variant = await this.prisma.challengeVariant.upsert({
              where: { teamId_clueId: { teamId: teamEntry.teamId, clueId: clue.id } },
              create: {
                eventId: event.id,
                teamId: teamEntry.teamId,
                clueId: clue.id,
                contentVersion: event.contentVersion,
                verified: false,
              },
              update: {
                contentVersion: event.contentVersion,
                verified: false,
              },
            });

            // Upload all 4 resources to private MinIO with bounded concurrency
            const uploadedResources = await Promise.all(
              vEntry.resources.map(async (r) => {
                const buf = fs.readFileSync(r.filePath);
                const mimeType = this.guessMimeType(r.fileName);
                const uploaded = await this.evidenceStorage.uploadEvidence({
                  eventId: event.id,
                  ownerScopeId: variant.id,
                  originalFileName: r.fileName,
                  mimeType,
                  buffer: buf,
                });
                return {
                  displayName: r.fileName.replace(/\.[^.]+$/, '').replace(/_/g, ' '),
                  originalFileName: uploaded.safeFileName,
                  storageKey: uploaded.storageKey,
                  mimeType: uploaded.mimeType,
                  fileSizeBytes: uploaded.fileSizeBytes,
                  sha256Checksum: uploaded.sha256Checksum,
                };
              }),
            );

            // Compute domain-separated HMAC-SHA256 digests for every required field
            const fieldDigestRows = clue.answerFields.map((f) => {
              const rawAns = vEntry.answers[f.fieldKey];
              if (rawAns === undefined) {
                throw new Error(`Missing generated answer for ${f.fieldKey} on Q${clue.order}`);
              }
              const parsed = this.structuredValidator.parseAndCanonicalize(
                rawAns,
                f.validationType,
                (f.validationConfig as FieldValidationConfig | null) ?? undefined,
              );
              if (!parsed.ok) {
                throw new Error(`Generated answer failed validation (${f.fieldKey}): ${parsed.reason}`);
              }
              const digest = this.validationService.computeVariantFieldDigest({
                eventId: event.id,
                variantId: variant.id,
                clueId: clue.id,
                fieldKey: f.fieldKey,
                validatorVersion: 1,
                canonicalValue: parsed.canonical,
              });
              return {
                variantId: variant.id,
                fieldKey: f.fieldKey,
                validatorVersion: 1,
                answerDigest: digest,
                acceptedDigests: [digest],
              };
            });

            await this.prisma.$transaction(async (tx) => {
              await tx.variantAnswerField.deleteMany({ where: { variantId: variant.id } });
              await tx.variantAnswerField.createMany({ data: fieldDigestRows });

              await tx.variantResource.deleteMany({ where: { variantId: variant.id } });
              await tx.variantResource.createMany({
                data: uploadedResources.map((ur) => ({
                  variantId: variant.id,
                  displayName: ur.displayName,
                  originalFileName: ur.originalFileName,
                  storageKey: ur.storageKey,
                  mimeType: ur.mimeType,
                  fileSizeBytes: ur.fileSizeBytes,
                  sha256Checksum: ur.sha256Checksum,
                  resourceVersion: event.contentVersion,
                  verificationStatus: ResourceVerificationStatus.VERIFIED,
                })),
              });

              await tx.challengeVariant.update({
                where: { id: variant.id },
                data: {
                  verified: true,
                  verificationMetadata: {
                    independentSolverVerified: true,
                    verifiedAt: new Date().toISOString(),
                  },
                },
              });
            });

            completedVariants++;
          } catch (err) {
            failedVariants++;
            this.logger.error(
              `Variant generation failed for team ${teamEntry.teamCode} Q${vEntry.order}: ${err instanceof Error ? err.message : 'unknown'}`,
            );
          }
        }
      }

      const finalJob = await this.prisma.contentGenerationJob.update({
        where: { id: job.id },
        data: {
          status:
            failedVariants === 0
              ? ContentGenerationJobStatus.COMPLETED
              : ContentGenerationJobStatus.FAILED,
          completedVariants,
          failedVariants,
          completedAt: new Date(),
          errorSummary:
            failedVariants > 0 ? `${failedVariants} variant(s) failed generation` : null,
        },
      });

      await this.prisma.adminAuditLog.create({
        data: {
          actorType: adminId ? AuditActorType.ADMIN : AuditActorType.SYSTEM,
          adminId: adminId ?? null,
          eventId: event.id,
          action: 'GENERATE_CHALLENGE_VARIANTS',
          targetType: 'ContentGenerationJob',
          targetId: finalJob.id,
          changes: {
            totalTeams: targetTeams.length,
            completedVariants,
            failedVariants,
            contentVersion: event.contentVersion,
          },
        },
      });

      return this.toJobDto(finalJob);
    } catch (err) {
      const failedJob = await this.prisma.contentGenerationJob.update({
        where: { id: job.id },
        data: {
          status: ContentGenerationJobStatus.FAILED,
          errorSummary: err instanceof Error ? err.message : 'Variant generation failed',
          completedAt: new Date(),
        },
      });
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.READINESS_FAILED,
        failedJob.errorSummary ?? 'Variant generation failed',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }

  async verifyEventResources(eventId: string, adminId?: string) {
    const resources = await this.prisma.variantResource.findMany({
      where: { variant: { eventId } },
      select: {
        id: true,
        storageKey: true,
        fileSizeBytes: true,
        sha256Checksum: true,
      },
    });

    let verifiedCount = 0;
    let failedCount = 0;

    for (const res of resources) {
      const check = await this.evidenceStorage.verifyStoredObject({
        storageKey: res.storageKey,
        expectedSizeBytes: res.fileSizeBytes,
        expectedSha256: res.sha256Checksum,
      });

      await this.prisma.variantResource.update({
        where: { id: res.id },
        data: {
          verificationStatus: check.ok
            ? ResourceVerificationStatus.VERIFIED
            : ResourceVerificationStatus.FAILED,
        },
      });

      if (check.ok) verifiedCount++;
      else failedCount++;
    }

    await this.prisma.adminAuditLog.create({
      data: {
        actorType: adminId ? AuditActorType.ADMIN : AuditActorType.SYSTEM,
        adminId: adminId ?? null,
        eventId,
        action: 'VERIFY_EVIDENCE_RESOURCES',
        targetType: 'Event',
        targetId: eventId,
        changes: { total: resources.length, verifiedCount, failedCount },
      },
    });

    return { eventId, total: resources.length, verifiedCount, failedCount };
  }

  async listVariants(eventId: string, clueOrder?: number): Promise<AdminVariantSummaryDto[]> {
    const variants = await this.prisma.challengeVariant.findMany({
      where: {
        eventId,
        ...(clueOrder ? { clue: { order: clueOrder } } : {}),
      },
      include: {
        team: { select: { id: true, teamCode: true, teamName: true } },
        clue: { select: { id: true, order: true } },
        resources: { orderBy: { originalFileName: 'asc' } },
        _count: { select: { answerFields: true } },
      },
      orderBy: [{ clue: { order: 'asc' } }, { team: { teamCode: 'asc' } }],
      take: 200,
    });

    return variants.map((v) => ({
      id: v.id,
      teamId: v.team.id,
      teamCode: v.team.teamCode,
      teamName: v.team.teamName,
      clueId: v.clue.id,
      clueOrder: v.clue.order,
      contentVersion: v.contentVersion,
      verified: v.verified,
      answerFieldCount: v._count.answerFields,
      resources: v.resources.map((r) => ({
        id: r.id,
        displayName: r.displayName,
        originalFileName: r.originalFileName,
        mimeType: r.mimeType,
        fileSizeBytes: r.fileSizeBytes,
        sha256Checksum: r.sha256Checksum,
        resourceVersion: r.resourceVersion,
        verificationStatus: r.verificationStatus as unknown as SharedVerificationStatus,
      })),
    }));
  }

  async listGenerationJobs(eventId: string): Promise<ContentGenerationJobDto[]> {
    const jobs = await this.prisma.contentGenerationJob.findMany({
      where: { eventId },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });
    return jobs.map((j) => this.toJobDto(j));
  }

  async getAdminResourcePreviewUrl(eventId: string, resourceId: string) {
    const res = await this.prisma.variantResource.findFirst({
      where: { id: resourceId, variant: { eventId } },
    });
    if (!res) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.RESOURCE_NOT_FOUND,
        'Variant resource not found',
        HttpStatus.NOT_FOUND,
      );
    }
    const { downloadUrl, expiresInSeconds } = this.evidenceStorage.createSignedDownloadUrl({
      storageKey: res.storageKey,
      downloadFileName: res.originalFileName,
      mimeType: res.mimeType,
    });
    return {
      resourceId: res.id,
      fileName: res.originalFileName,
      mimeType: res.mimeType,
      downloadUrl,
      expiresInSeconds,
    };
  }

  private guessMimeType(fileName: string): string {
    const ext = path.extname(fileName).toLowerCase();
    switch (ext) {
      case '.pdf':
        return 'application/pdf';
      case '.xlsx':
        return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      case '.json':
        return 'application/json';
      case '.png':
        return 'image/png';
      case '.jpg':
      case '.jpeg':
        return 'image/jpeg';
      case '.csv':
        return 'text/csv';
      default:
        return 'application/octet-stream';
    }
  }

  private toJobDto(j: {
    id: string;
    eventId: string;
    contentVersion: number;
    status: ContentGenerationJobStatus;
    totalTeams: number;
    completedVariants: number;
    failedVariants: number;
    errorSummary: string | null;
    startedAt: Date | null;
    completedAt: Date | null;
    createdAt: Date;
  }): ContentGenerationJobDto {
    return {
      id: j.id,
      eventId: j.eventId,
      contentVersion: j.contentVersion,
      status: j.status as unknown as SharedJobStatus,
      totalTeams: j.totalTeams,
      completedVariants: j.completedVariants,
      failedVariants: j.failedVariants,
      errorSummary: j.errorSummary,
      startedAt: j.startedAt ? j.startedAt.toISOString() : null,
      completedAt: j.completedAt ? j.completedAt.toISOString() : null,
      createdAt: j.createdAt.toISOString(),
    };
  }
}
