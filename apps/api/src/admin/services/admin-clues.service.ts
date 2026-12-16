import { HttpStatus, Injectable } from '@nestjs/common';
import {
  AnswerNormalizationMode,
  AuditActorType,
  ClueDifficulty,
  ClueStatus,
  EventStatus,
  Prisma,
} from '@prisma/client';
import {
  AdminClueDto,
  AnswerFieldInputType as SharedInputType,
  AnswerFieldValidationType as SharedValidationType,
  AnswerNormalizationMode as SharedNormalizationMode,
  ClueDifficulty as SharedClueDifficulty,
  ClueStatus as SharedClueStatus,
  CRYPTIX_ERROR_CODES,
} from '@cryptix/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { CryptixHttpException } from '../../common/exceptions/cryptix.exception';
import { AnswerNormalizationService } from '../../clues/answer-normalization.service';
import { AnswerValidationService } from '../../clues/answer-validation.service';
import { CreateClueDto, UpdateClueDto } from '../dto/admin.dto';

@Injectable()
export class AdminCluesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly normalizationService: AnswerNormalizationService,
    private readonly validationService: AnswerValidationService,
  ) {}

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
}
