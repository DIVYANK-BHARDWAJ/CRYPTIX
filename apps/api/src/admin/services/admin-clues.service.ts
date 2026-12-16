import { HttpStatus, Injectable } from '@nestjs/common';
import {
  AnswerNormalizationMode,
  AuditActorType,
  ClueDifficulty,
  ClueReleaseStatus,
  ClueStatus,
  EventStatus,
  Prisma,
  TeamStatus,
} from '@prisma/client';
import {
  AdminClueDto,
  AdminQuestionControlResponse,
  AnswerFieldInputType as SharedInputType,
  AnswerFieldValidationType as SharedValidationType,
  AnswerNormalizationMode as SharedNormalizationMode,
  ClueDifficulty as SharedClueDifficulty,
  ClueStatus as SharedClueStatus,
  CRYPTIX_ERROR_CODES,
  EventStatus as SharedEventStatus,
} from '@cryptix/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { SharedCacheService } from '../../common/cache/shared-cache.service';
import { CryptixHttpException } from '../../common/exceptions/cryptix.exception';
import { AnswerNormalizationService } from '../../clues/answer-normalization.service';
import { AnswerValidationService } from '../../clues/answer-validation.service';
import { CompetitionClockService } from '../../events/competition-clock.service';
import { CreateClueDto, UpdateClueDto } from '../dto/admin.dto';

@Injectable()
export class AdminCluesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly normalizationService: AnswerNormalizationService,
    private readonly validationService: AnswerValidationService,
    private readonly clockService: CompetitionClockService,
    private readonly cache: SharedCacheService,
  ) {}

  private async invalidateReleaseCache(eventId: string): Promise<void> {
    await Promise.all([
      this.cache.del(`cryptix:event-meta:${eventId}`),
      this.cache.del(`cryptix:released-clue:${eventId}`),
      this.cache.del(`cryptix:released-clue-full:${eventId}`),
    ]);
  }

  private toClueDto(clue: {
    id: string;
    eventId: string;
    order: number;
    title: string;
    questionText: string;
    organizerNotes: string | null;
    difficulty: ClueDifficulty;
    points: number;
    answerNormalizationMode: AnswerNormalizationMode;
    status: ClueStatus;
    answersUpdatedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    _count?: { answers: number };
    answerFields?: Array<{
      id: string;
      fieldKey: string;
      label: string;
      inputType: string;
      validationType: string;
      displayOrder: number;
      required: boolean;
      unit: string | null;
      roundingHint: string | null;
    }>;
    resources?: Array<{
      id: string;
      displayName: string;
      mimeType: string;
      fileSizeBytes: number;
    }>;
  }): AdminClueDto {
    const answerCount = clue._count?.answers ?? 0;
    const fieldCount = clue.answerFields?.length ?? 0;
    return {
      id: clue.id,
      eventId: clue.eventId,
      order: clue.order,
      title: clue.title,
      questionText: clue.questionText,
      organizerNotes: clue.organizerNotes,
      difficulty: clue.difficulty as unknown as SharedClueDifficulty,
      points: clue.points,
      answerNormalizationMode:
        clue.answerNormalizationMode as unknown as SharedNormalizationMode,
      status: clue.status as unknown as SharedClueStatus,
      answerConfigured: answerCount > 0 || fieldCount > 0,
      answerVariantCount: answerCount || fieldCount,
      answersUpdatedAt: clue.answersUpdatedAt ? clue.answersUpdatedAt.toISOString() : null,
      answerFields: clue.answerFields?.map((f) => ({
        id: f.id,
        fieldKey: f.fieldKey,
        label: f.label,
        inputType: f.inputType as unknown as SharedInputType,
        validationType: f.validationType as unknown as SharedValidationType,
        displayOrder: f.displayOrder,
        required: f.required,
        unit: f.unit,
        roundingHint: f.roundingHint,
      })),
      resources: clue.resources ?? [],
      createdAt: clue.createdAt.toISOString(),
      updatedAt: clue.updatedAt.toISOString(),
    };
  }

  private buildAnswerDigests(
    clueId: string,
    mode: AnswerNormalizationMode,
    rawAnswers: string[],
  ): Array<{ clueId: string; answerDigest: string; normalizationMode: AnswerNormalizationMode }> {
    const seenNormalized = new Set<string>();
    const rows: Array<{
      clueId: string;
      answerDigest: string;
      normalizationMode: AnswerNormalizationMode;
    }> = [];

    for (const raw of rawAnswers) {
      const normalized = this.normalizationService.normalize(raw, mode);
      if (seenNormalized.has(normalized)) continue;
      seenNormalized.add(normalized);
      rows.push({
        clueId,
        answerDigest: this.validationService.computeDigest(clueId, mode, normalized),
        normalizationMode: mode,
      });
    }

    if (rows.length === 0) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.INVALID_ANSWER_CONFIGURATION,
        'At least one non-empty accepted answer is required',
        HttpStatus.BAD_REQUEST,
      );
    }

    return rows;
  }

  async listClues(eventId: string): Promise<AdminClueDto[]> {
    const clues = await this.prisma.clue.findMany({
      where: { eventId, status: { not: ClueStatus.ARCHIVED } },
      orderBy: { order: 'asc' },
      include: {
        _count: { select: { answers: true } },
        answerFields: { orderBy: { displayOrder: 'asc' } },
        resources: {
          select: { id: true, displayName: true, mimeType: true, fileSizeBytes: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    return clues.map((c) => this.toClueDto(c));
  }

  async getClue(clueId: string): Promise<AdminClueDto> {
    const clue = await this.prisma.clue.findUnique({
      where: { id: clueId },
      include: {
        _count: { select: { answers: true } },
        answerFields: { orderBy: { displayOrder: 'asc' } },
        resources: {
          select: { id: true, displayName: true, mimeType: true, fileSizeBytes: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!clue) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.CLUE_NOT_FOUND,
        'Challenge not found',
        HttpStatus.NOT_FOUND,
      );
    }
    return this.toClueDto(clue);
  }

  async createClue(
    dto: CreateClueDto,
    adminId: string,
    correlationId?: string,
  ): Promise<AdminClueDto> {
    const mode = dto.answerNormalizationMode ?? AnswerNormalizationMode.TRIM_CASE_INSENSITIVE;

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${dto.eventId}::uuid FOR UPDATE`;
        const event = await tx.event.findUnique({ where: { id: dto.eventId } });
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
            `Cannot create challenges once event is ${event.status}`,
            HttpStatus.CONFLICT,
          );
        }

        const now = new Date();
        const clue = await tx.clue.create({
          data: {
            eventId: dto.eventId,
            order: dto.order,
            title: dto.title.trim(),
            questionText: dto.questionText.trim(),
            organizerNotes: dto.organizerNotes?.trim() ?? null,
            difficulty: dto.difficulty ?? ClueDifficulty.MEDIUM,
            points: dto.points ?? 100,
            answerNormalizationMode: mode,
            answersUpdatedAt: dto.acceptedAnswers?.length ? now : null,
            status: ClueStatus.DRAFT,
          },
        });

        if (dto.acceptedAnswers && dto.acceptedAnswers.length > 0) {
          const answerRows = this.buildAnswerDigests(clue.id, mode, dto.acceptedAnswers);
          await tx.clueAnswer.createMany({ data: answerRows });
        }

        if (event.status === EventStatus.READY) {
          await tx.event.update({
            where: { id: event.id },
            data: { status: EventStatus.DRAFT, version: { increment: 1 } },
          });
        }

        await tx.adminAuditLog.create({
          data: {
            actorType: AuditActorType.ADMIN,
            adminId,
            eventId: dto.eventId,
            action: 'CLUE_CREATED',
            targetType: 'Clue',
            targetId: clue.id,
            changes: {
              order: clue.order,
              title: clue.title,
              points: clue.points,
              answerVariantCount: dto.acceptedAnswers?.length ?? 0,
            },
            correlationId,
          },
        });

        return tx.clue.findUniqueOrThrow({
          where: { id: clue.id },
          include: {
            _count: { select: { answers: true } },
            resources: {
              select: { id: true, displayName: true, mimeType: true, fileSizeBytes: true },
            },
          },
        });
      });

      return this.toClueDto(created);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.INVALID_CLUE_ORDER,
          `Challenge order ${dto.order} already exists in this event`,
          HttpStatus.CONFLICT,
        );
      }
      throw err;
    }
  }

  async updateClue(
    clueId: string,
    dto: UpdateClueDto,
    adminId: string,
    correlationId?: string,
  ): Promise<AdminClueDto> {
    const existing = await this.prisma.clue.findUnique({
      where: { id: clueId },
      select: { id: true, eventId: true, answerNormalizationMode: true },
    });
    if (!existing) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.CLUE_NOT_FOUND,
        'Challenge not found',
        HttpStatus.NOT_FOUND,
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${existing.eventId}::uuid FOR UPDATE`;
      const event = await tx.event.findUnique({ where: { id: existing.eventId } });
      if (!event || (event.status !== EventStatus.DRAFT && event.status !== EventStatus.READY)) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.EVENT_CONFIGURATION_LOCKED,
          'Challenges cannot be modified after event start',
          HttpStatus.CONFLICT,
        );
      }

      const modeChanged =
        dto.answerNormalizationMode !== undefined &&
        dto.answerNormalizationMode !== existing.answerNormalizationMode;

      if (modeChanged && (!dto.acceptedAnswers || dto.acceptedAnswers.length === 0)) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.INVALID_ANSWER_CONFIGURATION,
          'Changing answerNormalizationMode requires replacing acceptedAnswers',
          HttpStatus.BAD_REQUEST,
        );
      }

      const targetMode = dto.answerNormalizationMode ?? existing.answerNormalizationMode;
      const now = new Date();

      await tx.clue.update({
        where: { id: clueId },
        data: {
          ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
          ...(dto.questionText !== undefined ? { questionText: dto.questionText.trim() } : {}),
          ...(dto.organizerNotes !== undefined
            ? { organizerNotes: dto.organizerNotes.trim() }
            : {}),
          ...(dto.difficulty !== undefined ? { difficulty: dto.difficulty } : {}),
          ...(dto.points !== undefined ? { points: dto.points } : {}),
          ...(dto.answerNormalizationMode !== undefined
            ? { answerNormalizationMode: dto.answerNormalizationMode }
            : {}),
          ...(dto.acceptedAnswers ? { answersUpdatedAt: now } : {}),
        },
      });

      if (dto.acceptedAnswers) {
        const rows = this.buildAnswerDigests(clueId, targetMode, dto.acceptedAnswers);
        await tx.clueAnswer.deleteMany({ where: { clueId } });
        await tx.clueAnswer.createMany({ data: rows });

        await tx.adminAuditLog.create({
          data: {
            actorType: AuditActorType.ADMIN,
            adminId,
            eventId: existing.eventId,
            action: 'CLUE_ANSWERS_REPLACED',
            targetType: 'Clue',
            targetId: clueId,
            changes: {
              normalizationMode: targetMode,
              variantCount: rows.length,
            },
            correlationId,
          },
        });
      }

      if (event.status === EventStatus.READY) {
        await tx.event.update({
          where: { id: event.id },
          data: { status: EventStatus.DRAFT, version: { increment: 1 } },
        });
      }

      await tx.adminAuditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          adminId,
          eventId: existing.eventId,
          action: 'CLUE_UPDATED',
          targetType: 'Clue',
          targetId: clueId,
          changes: { updatedFields: Object.keys(dto).filter((k) => k !== 'acceptedAnswers') },
          correlationId,
        },
      });

      return tx.clue.findUniqueOrThrow({
        where: { id: clueId },
        include: {
          _count: { select: { answers: true } },
          resources: {
            select: { id: true, displayName: true, mimeType: true, fileSizeBytes: true },
          },
        },
      });
    });

    return this.toClueDto(updated);
  }

  async deleteClue(clueId: string, adminId: string, correlationId?: string): Promise<void> {
    const clue = await this.prisma.clue.findUnique({
      where: { id: clueId },
      include: { _count: { select: { submissions: true, solves: true } } },
    });
    if (!clue) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.CLUE_NOT_FOUND,
        'Challenge not found',
        HttpStatus.NOT_FOUND,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${clue.eventId}::uuid FOR UPDATE`;
      const event = await tx.event.findUnique({ where: { id: clue.eventId } });
      if (!event || (event.status !== EventStatus.DRAFT && event.status !== EventStatus.READY)) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.EVENT_CONFIGURATION_LOCKED,
          'Challenges cannot be deleted after event start',
          HttpStatus.CONFLICT,
        );
      }

      if (clue._count.submissions > 0 || clue._count.solves > 0) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.EVENT_CONFIGURATION_LOCKED,
          'Cannot delete challenge with historical submissions or solves',
          HttpStatus.CONFLICT,
        );
      }

      await tx.clue.delete({ where: { id: clueId } });

      if (event.status === EventStatus.READY) {
        await tx.event.update({
          where: { id: event.id },
          data: { status: EventStatus.DRAFT, version: { increment: 1 } },
        });
      }

      await tx.adminAuditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          adminId,
          eventId: clue.eventId,
          action: 'CLUE_DELETED',
          targetType: 'Clue',
          targetId: clueId,
          changes: { order: clue.order, title: clue.title },
          correlationId,
        },
      });
    });
  }

  async reorderClues(
    eventId: string,
    clueIds: string[],
    adminId: string,
    correlationId?: string,
  ): Promise<AdminClueDto[]> {
    if (new Set(clueIds).size !== clueIds.length) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.INVALID_CLUE_ORDER,
        'Duplicate challenge IDs in reorder request',
        HttpStatus.BAD_REQUEST,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${eventId}::uuid FOR UPDATE`;
      const event = await tx.event.findUnique({ where: { id: eventId } });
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
          'Cannot reorder challenges after event start',
          HttpStatus.CONFLICT,
        );
      }

      const existingClues = await tx.clue.findMany({
        where: { eventId, status: { not: ClueStatus.ARCHIVED } },
        select: { id: true },
      });

      const existingIds = new Set(existingClues.map((c) => c.id));
      if (
        existingClues.length !== clueIds.length ||
        !clueIds.every((id) => existingIds.has(id))
      ) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.INVALID_CLUE_ORDER,
          'Reorder list must contain the exact set of challenges belonging to this event',
          HttpStatus.BAD_REQUEST,
        );
      }

      // Two-phase negative-order shift prevents transient @@unique([eventId, order]) collisions
      for (let i = 0; i < clueIds.length; i++) {
        await tx.clue.update({
          where: { id: clueIds[i] },
          data: { order: -(i + 1) },
        });
      }
      for (let i = 0; i < clueIds.length; i++) {
        await tx.clue.update({
          where: { id: clueIds[i] },
          data: { order: i + 1 },
        });
      }

      if (event.status === EventStatus.READY) {
        await tx.event.update({
          where: { id: event.id },
          data: { status: EventStatus.DRAFT, version: { increment: 1 } },
        });
      }

      await tx.adminAuditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          adminId,
          eventId,
          action: 'CLUES_REORDERED',
          targetType: 'Event',
          targetId: eventId,
          changes: { orderedIds: clueIds },
          correlationId,
        },
      });
    });

    return this.listClues(eventId);
  }

  async publishClue(
    clueId: string,
    adminId: string,
    correlationId?: string,
  ): Promise<AdminClueDto> {
    const clue = await this.prisma.clue.findUnique({
      where: { id: clueId },
      include: { _count: { select: { answers: true, answerFields: true } } },
    });
    if (!clue) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.CLUE_NOT_FOUND,
        'Challenge not found',
        HttpStatus.NOT_FOUND,
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${clue.eventId}::uuid FOR UPDATE`;
      const event = await tx.event.findUnique({ where: { id: clue.eventId } });
      if (!event || (event.status !== EventStatus.DRAFT && event.status !== EventStatus.READY)) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.EVENT_CONFIGURATION_LOCKED,
          'Cannot publish challenges after event start',
          HttpStatus.CONFLICT,
        );
      }

      if (
        clue.title.trim().length === 0 ||
        clue.questionText.trim().length === 0 ||
        clue.points <= 0 ||
        clue.order < 1 ||
        (clue._count.answers === 0 && clue._count.answerFields === 0)
      ) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.READINESS_FAILED,
          'Challenge must have valid title, question, points, order, and configured accepted answers before publishing',
          HttpStatus.BAD_REQUEST,
        );
      }

      const res = await tx.clue.update({
        where: { id: clueId },
        data: { status: ClueStatus.PUBLISHED },
        include: {
          _count: { select: { answers: true } },
          resources: {
            select: { id: true, displayName: true, mimeType: true, fileSizeBytes: true },
          },
        },
      });

      await tx.adminAuditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          adminId,
          eventId: clue.eventId,
          action: 'CLUE_PUBLISHED',
          targetType: 'Clue',
          targetId: clueId,
          changes: { order: clue.order },
          correlationId,
        },
      });

      return res;
    });

    return this.toClueDto(updated);
  }

  async unpublishClue(
    clueId: string,
    adminId: string,
    correlationId?: string,
  ): Promise<AdminClueDto> {
    const clue = await this.prisma.clue.findUnique({
      where: { id: clueId },
      select: { id: true, eventId: true, order: true },
    });
    if (!clue) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.CLUE_NOT_FOUND,
        'Challenge not found',
        HttpStatus.NOT_FOUND,
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${clue.eventId}::uuid FOR UPDATE`;
      const event = await tx.event.findUnique({ where: { id: clue.eventId } });
      if (!event || (event.status !== EventStatus.DRAFT && event.status !== EventStatus.READY)) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.EVENT_CONFIGURATION_LOCKED,
          'Cannot unpublish challenges after event start',
          HttpStatus.CONFLICT,
        );
      }

      if (event.status === EventStatus.READY) {
        await tx.event.update({
          where: { id: event.id },
          data: { status: EventStatus.DRAFT, version: { increment: 1 } },
        });
      }

      const res = await tx.clue.update({
        where: { id: clueId },
        data: { status: ClueStatus.DRAFT },
        include: {
          _count: { select: { answers: true } },
          resources: {
            select: { id: true, displayName: true, mimeType: true, fileSizeBytes: true },
          },
        },
      });

      await tx.adminAuditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          adminId,
          eventId: clue.eventId,
          action: 'CLUE_UNPUBLISHED',
          targetType: 'Clue',
          targetId: clueId,
          changes: { order: clue.order },
          correlationId,
        },
      });

      return res;
    });

    return this.toClueDto(updated);
  }

  async testAnswer(
    clueId: string,
    candidateAnswer: string,
  ): Promise<{ accepted: boolean; normalizationMode: SharedNormalizationMode }> {
    const clue = await this.prisma.clue.findUnique({
      where: { id: clueId },
      include: {
        event: { select: { status: true } },
        answers: { select: { answerDigest: true, normalizationMode: true } },
      },
    });
    if (!clue) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.CLUE_NOT_FOUND,
        'Challenge not found',
        HttpStatus.NOT_FOUND,
      );
    }

    if (
      clue.event.status !== EventStatus.DRAFT &&
      clue.event.status !== EventStatus.READY
    ) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.EVENT_CONFIGURATION_LOCKED,
        'Answer tester is disabled once the competition has started',
        HttpStatus.CONFLICT,
      );
    }

    const normalized = this.normalizationService.normalize(
      candidateAnswer,
      clue.answerNormalizationMode,
    );
    const accepted = this.validationService.verifyAnswer({
      clueId: clue.id,
      normalizedAnswer: normalized,
      clueMode: clue.answerNormalizationMode,
      acceptedAnswers: clue.answers,
    });

    return {
      accepted,
      normalizationMode:
        clue.answerNormalizationMode as unknown as SharedNormalizationMode,
    };
  }

  async releaseClue(
    eventId: string,
    clueId: string,
    adminId: string,
    correlationId?: string,
  ): Promise<AdminQuestionControlResponse> {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${eventId}::uuid FOR UPDATE`;
      const event = await tx.event.findUnique({ where: { id: eventId } });
      if (!event) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.EVENT_NOT_FOUND,
          'Event not found',
          HttpStatus.NOT_FOUND,
        );
      }
      if (event.status !== EventStatus.LIVE) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.INVALID_EVENT_TRANSITION,
          `Questions can only be released when event is LIVE (current: ${event.status})`,
          HttpStatus.CONFLICT,
        );
      }

      const clues = await tx.clue.findMany({
        where: { eventId, status: ClueStatus.PUBLISHED },
        orderBy: { order: 'asc' },
      });
      const target = clues.find((c) => c.id === clueId);
      if (!target) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.CLUE_NOT_FOUND,
          'Published question not found in this event',
          HttpStatus.NOT_FOUND,
        );
      }
      if (target.releaseStatus === ClueReleaseStatus.RELEASED) {
        return; // Idempotent retry
      }
      if (target.releaseStatus !== ClueReleaseStatus.LOCKED) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.INVALID_EVENT_TRANSITION,
          `Question Q${target.order} is already ${target.releaseStatus} and cannot be reopened`,
          HttpStatus.CONFLICT,
        );
      }

      const activeOther = clues.find((c) => c.releaseStatus === ClueReleaseStatus.RELEASED);
      if (activeOther) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.INVALID_EVENT_TRANSITION,
          `Close Question Q${activeOther.order} before releasing Question Q${target.order}`,
          HttpStatus.CONFLICT,
        );
      }

      const unclosedPrior = clues.find(
        (c) => c.order < target.order && c.releaseStatus !== ClueReleaseStatus.CLOSED,
      );
      if (unclosedPrior) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.INVALID_EVENT_TRANSITION,
          `Question Q${unclosedPrior.order} must be released and closed before releasing Question Q${target.order}`,
          HttpStatus.CONFLICT,
        );
      }

      await tx.clue.update({
        where: { id: target.id },
        data: {
          releaseStatus: ClueReleaseStatus.RELEASED,
          releasedAt: now,
          releasedByAdminId: adminId,
        },
      });

      await tx.event.update({
        where: { id: eventId },
        data: { version: { increment: 1 } },
      });

      await tx.adminAuditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          adminId,
          eventId,
          action: 'QUESTION_RELEASED',
          targetType: 'Clue',
          targetId: target.id,
          changes: { order: target.order, title: target.title },
          correlationId,
        },
      });
    });

    await this.invalidateReleaseCache(eventId);
    return this.getQuestionControlSummary(eventId);
  }

  async closeClue(
    eventId: string,
    clueId: string,
    adminId: string,
    correlationId?: string,
  ): Promise<AdminQuestionControlResponse> {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${eventId}::uuid FOR UPDATE`;
      const target = await tx.clue.findFirst({
        where: { id: clueId, eventId },
      });
      if (!target) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.CLUE_NOT_FOUND,
          'Question not found in this event',
          HttpStatus.NOT_FOUND,
        );
      }
      if (target.releaseStatus === ClueReleaseStatus.CLOSED) {
        return; // Idempotent retry
      }
      if (target.releaseStatus !== ClueReleaseStatus.RELEASED) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.INVALID_EVENT_TRANSITION,
          `Only a RELEASED question can be closed (current: ${target.releaseStatus})`,
          HttpStatus.CONFLICT,
        );
      }

      const [eligibleTeams, solvedTeams] = await Promise.all([
        tx.team.count({ where: { eventId, status: { not: TeamStatus.DISQUALIFIED } } }),
        tx.solve.count({ where: { eventId, clueId: target.id } }),
      ]);

      await tx.clue.update({
        where: { id: target.id },
        data: {
          releaseStatus: ClueReleaseStatus.CLOSED,
          closedAt: now,
          closedByAdminId: adminId,
        },
      });

      await tx.event.update({
        where: { id: eventId },
        data: { version: { increment: 1 } },
      });

      await tx.adminAuditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          adminId,
          eventId,
          action: 'QUESTION_CLOSED',
          targetType: 'Clue',
          targetId: target.id,
          changes: {
            order: target.order,
            solvedTeams,
            unsolvedZeroMarkTeams: Math.max(0, eligibleTeams - solvedTeams),
          },
          correlationId,
        },
      });
    });

    await this.invalidateReleaseCache(eventId);
    return this.getQuestionControlSummary(eventId);
  }

  async getQuestionControlSummary(eventId: string): Promise<AdminQuestionControlResponse> {
    const serverNow = new Date();
    const [event, clues, eligibleTeams, solves, submissions, pauses] = await Promise.all([
      this.prisma.event.findUnique({ where: { id: eventId } }),
      this.prisma.clue.findMany({
        where: { eventId },
        orderBy: { order: 'asc' },
      }),
      this.prisma.team.count({
        where: { eventId, status: { not: TeamStatus.DISQUALIFIED } },
      }),
      this.prisma.solve.findMany({
        where: { eventId },
        select: {
          clueId: true,
          teamId: true,
          effectiveSolveDurationMs: true,
          elapsedMilliseconds: true,
        },
      }),
      this.prisma.submission.findMany({
        where: { eventId },
        select: { clueId: true, teamId: true, isCorrect: true },
      }),
      this.prisma.eventPause.findMany({
        where: { eventId },
        select: { pausedAt: true, resumedAt: true },
      }),
    ]);

    if (!event) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.EVENT_NOT_FOUND,
        'Event not found',
        HttpStatus.NOT_FOUND,
      );
    }

    const timing = this.clockService.buildTimingDto(event, serverNow);
    const computeOverlapPauseMs = (start: Date, end: Date): number => {
      const s = start.getTime();
      const e = end.getTime();
      if (e <= s) return 0;
      let total = 0;
      for (const p of pauses) {
        const ps = p.pausedAt.getTime();
        const pe = (p.resumedAt ?? serverNow).getTime();
        const ov = Math.min(e, pe) - Math.max(s, ps);
        if (ov > 0) total += ov;
      }
      return total;
    };

    const released = clues.find((c) => c.releaseStatus === ClueReleaseStatus.RELEASED) ?? null;

    const questions = clues.map((c) => {
      const clueSolves = solves.filter((s) => s.clueId === c.id);
      const clueSubs = submissions.filter((s) => s.clueId === c.id);
      const submittedTeamIds = new Set(clueSubs.map((s) => s.teamId));
      const solvedTeams = clueSolves.length;
      const submittedTeams = submittedTeamIds.size;
      const unsolvedTeams = Math.max(0, eligibleTeams - solvedTeams);
      const notSubmittedTeams = Math.max(0, eligibleTeams - submittedTeams);
      const incorrectAttempts = clueSubs.filter((s) => !s.isCorrect).length;
      const durations = clueSolves
        .map((s) => s.effectiveSolveDurationMs ?? s.elapsedMilliseconds)
        .filter((d) => d >= 0);
      const averageSolveDurationMs =
        durations.length > 0
          ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
          : null;
      const fastestSolveDurationMs = durations.length > 0 ? Math.min(...durations) : null;
      const completionRatePct =
        eligibleTeams > 0 ? Math.round((solvedTeams / eligibleTeams) * 100) : 0;

      let questionElapsedMilliseconds = 0;
      if (c.releasedAt) {
        const endRef = c.closedAt ?? (event.status === EventStatus.PAUSED && event.pausedAt ? event.pausedAt : serverNow);
        questionElapsedMilliseconds = Math.max(
          0,
          endRef.getTime() - c.releasedAt.getTime() - computeOverlapPauseMs(c.releasedAt, endRef),
        );
      }

      return {
        clueId: c.id,
        order: c.order,
        title: c.title,
        points: c.points,
        publicationStatus: c.status,
        releaseStatus: c.releaseStatus,
        releasedAt: c.releasedAt ? c.releasedAt.toISOString() : null,
        closedAt: c.closedAt ? c.closedAt.toISOString() : null,
        questionElapsedMilliseconds,
        eligibleTeams,
        submittedTeams,
        solvedTeams,
        unsolvedTeams,
        notSubmittedTeams,
        incorrectAttempts,
        averageSolveDurationMs,
        fastestSolveDurationMs,
        completionRatePct,
      };
    });

    return {
      eventId: event.id,
      eventStatus: event.status as unknown as SharedEventStatus,
      remainingMilliseconds: timing.remainingMilliseconds,
      currentlyReleasedClueId: released?.id ?? null,
      currentlyReleasedOrder: released?.order ?? null,
      questions,
    };
  }
}
