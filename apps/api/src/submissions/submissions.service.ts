import { HttpStatus, Injectable } from '@nestjs/common';
import {
  ClueReleaseStatus,
  ClueStatus,
  EventStatus,
  SubmissionResultStatus,
  TeamStatus,
} from '@prisma/client';
import { CRYPTIX_ERROR_CODES, SubmitAnswerResponse } from '@cryptix/shared';
import { PrismaService } from '../prisma/prisma.service';
import { CryptixHttpException } from '../common/exceptions/cryptix.exception';
import { CompetitionClockService } from '../events/competition-clock.service';
import { AnswerNormalizationService } from '../clues/answer-normalization.service';
import { AnswerValidationService } from '../clues/answer-validation.service';
import {
  FieldValidationConfig,
  StructuredAnswerValidatorService,
} from '../clues/structured-answer-validator.service';
import { SubmitAnswerDto } from './dto/submit-answer.dto';

@Injectable()
export class SubmissionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clockService: CompetitionClockService,
    private readonly normalizationService: AnswerNormalizationService,
    private readonly validationService: AnswerValidationService,
    private readonly structuredValidator: StructuredAnswerValidatorService,
  ) {}

  private serializeCanonicalPayload(dto: SubmitAnswerDto): string {
    if (dto.answers && Object.keys(dto.answers).length > 0) {
      const sorted: Record<string, string> = {};
      for (const k of Object.keys(dto.answers).sort()) {
        sorted[k] = String(dto.answers[k]);
      }
      return JSON.stringify(sorted);
    }
    return dto.answer ?? '';
  }

  async submitAnswer(
    teamId: string,
    eventId: string,
    dto: SubmitAnswerDto,
    submittedByMemberId?: string,
  ): Promise<SubmitAnswerResponse> {
    if (!dto.answer && (!dto.answers || Object.keys(dto.answers).length === 0)) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.VALIDATION_ERROR,
        'An answer or structured answers map is required',
        HttpStatus.BAD_REQUEST,
      );
    }

    const canonicalPayload = this.serializeCanonicalPayload(dto);

    return this.prisma.$transaction(async (tx) => {
      // 1. Acquire shared lock on Event (concurrent across teams, mutually exclusive with admin FOR UPDATE)
      await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${eventId}::uuid FOR SHARE`;

      // 2. Acquire exclusive row lock on Team (serializes concurrent submissions from the same team)
      await tx.$queryRaw`SELECT id FROM "Team" WHERE id = ${teamId}::uuid FOR UPDATE`;

      const [event, team] = await Promise.all([
        tx.event.findUnique({ where: { id: eventId } }),
        tx.team.findUnique({ where: { id: teamId } }),
      ]);

      if (!event || !team) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.UNAUTHENTICATED,
          'Team or event not found',
          HttpStatus.UNAUTHORIZED,
        );
      }

      // 3. Idempotency check BEFORE deadline/state/cooldown checks so retries recover original outcome
      const existing = await tx.submission.findUnique({
        where: { teamId_requestId: { teamId, requestId: dto.requestId } },
        include: { solve: true },
      });

      if (existing) {
        if (existing.clueId !== dto.clueId || existing.submittedAnswer !== canonicalPayload) {
          throw new CryptixHttpException(
            CRYPTIX_ERROR_CODES.IDEMPOTENCY_CONFLICT,
            'Request ID already used with a different clue or answer',
            HttpStatus.CONFLICT,
          );
        }

        if (!existing.isCorrect) {
          return {
            result: 'INCORRECT',
            submissionId: existing.id,
            requestId: existing.requestId,
            submittedAt: existing.submittedAt.toISOString(),
            awardedPoints: 0,
            score: team.score,
            currentClueOrder: team.currentClueOrder,
          };
        }

        const wasFinalSolve =
          team.status === TeamStatus.COMPLETED &&
          team.completedAt !== null &&
          team.completedAt.getTime() === existing.submittedAt.getTime();

        if (wasFinalSolve) {
          return {
            result: 'FINISHED',
            submissionId: existing.id,
            requestId: existing.requestId,
            submittedAt: existing.submittedAt.toISOString(),
            awardedPoints: existing.solve?.awardedPoints ?? 0,
            score: team.score,
            completedAt: team.completedAt!.toISOString(),
          };
        }

        return {
          result: 'CORRECT',
          submissionId: existing.id,
          requestId: existing.requestId,
          submittedAt: existing.submittedAt.toISOString(),
          awardedPoints: existing.solve?.awardedPoints ?? 0,
          score: team.score,
          currentClueOrder: team.currentClueOrder,
        };
      }

      // 4. Authoritative acceptance timestamp captured AFTER locks are acquired
      const acceptedAt = new Date();

      // 5. Verify event state and deadline
      if (event.status === EventStatus.DRAFT || event.status === EventStatus.READY) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.EVENT_NOT_STARTED,
          'Competition has not started yet',
          HttpStatus.CONFLICT,
        );
      }
      if (event.status === EventStatus.PAUSED) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.EVENT_PAUSED,
          'Competition is currently paused',
          HttpStatus.CONFLICT,
        );
      }
      if (event.status === EventStatus.CANCELLED) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.EVENT_CANCELLED,
          'Competition has been cancelled',
          HttpStatus.CONFLICT,
        );
      }
      if (event.status === EventStatus.FINISHED) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.EVENT_FINISHED,
          'Competition has already finished',
          HttpStatus.CONFLICT,
        );
      }
      if (this.clockService.isDeadlinePassed(event, acceptedAt)) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.EVENT_EXPIRED,
          'Competition deadline has passed',
          HttpStatus.CONFLICT,
        );
      }

      // 6. Verify team eligibility
      if (team.status === TeamStatus.DISQUALIFIED) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.TEAM_DISQUALIFIED,
          'Team is disqualified from this competition',
          HttpStatus.FORBIDDEN,
        );
      }
      if (team.status === TeamStatus.EXPIRED) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.EVENT_EXPIRED,
          'Team session has expired',
          HttpStatus.CONFLICT,
        );
      }
      if (team.status === TeamStatus.COMPLETED) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.TEAM_COMPLETED,
          'Team has already completed all challenges',
          HttpStatus.CONFLICT,
        );
      }

      // 6b. Server-enforced cooldown after incorrect submissions (does not apply to idempotent retries)
      if (event.submissionCooldownSeconds > 0 && team.lastIncorrectSubmissionAt) {
        const elapsedSinceWrongMs =
          acceptedAt.getTime() - team.lastIncorrectSubmissionAt.getTime();
        const cooldownMs = event.submissionCooldownSeconds * 1000;
        if (elapsedSinceWrongMs < cooldownMs) {
          const remainingMs = cooldownMs - elapsedSinceWrongMs;
          throw new CryptixHttpException(
            CRYPTIX_ERROR_CODES.SUBMISSION_COOLDOWN,
            `Please wait ${Math.ceil(remainingMs / 1000)}s before submitting another attempt`,
            HttpStatus.TOO_MANY_REQUESTS,
            { cooldownRemainingMs: remainingMs },
          );
        }
      }

      // 7. Resolve currently RELEASED clue for this event and verify submitted clueId matches
      const currentClue = await tx.clue.findFirst({
        where: {
          eventId,
          releaseStatus: ClueReleaseStatus.RELEASED,
          status: ClueStatus.PUBLISHED,
        },
        include: {
          answers: {
            select: {
              answerDigest: true,
              normalizationMode: true,
            },
          },
          answerFields: {
            orderBy: { displayOrder: 'asc' },
          },
        },
      });

      if (!currentClue || currentClue.id !== dto.clueId) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.STALE_CLUE,
          'Submitted clue is not currently released for submissions',
          HttpStatus.CONFLICT,
        );
      }

      const alreadySolved = await tx.solve.findUnique({
        where: {
          teamId_clueId: {
            teamId,
            clueId: currentClue.id,
          },
        },
        select: { id: true },
      });
      if (alreadySolved) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.STALE_CLUE,
          'Your team has already solved this question',
          HttpStatus.CONFLICT,
        );
      }

      // 8. Normalize and validate answer deterministically (structured multi-field vs legacy single-answer)
      let isCorrect = false;
      let normalizedAnswer = '';
      let variantId: string | null = null;
      let submittedAnswersJson: Record<string, string> | undefined;

      if (currentClue.answerFields.length > 0) {
        if (!dto.answers || typeof dto.answers !== 'object') {
          throw new CryptixHttpException(
            CRYPTIX_ERROR_CODES.INVALID_STRUCTURED_ANSWERS,
            'Structured answers object is required for this challenge',
            HttpStatus.BAD_REQUEST,
          );
        }

        const expectedKeys = new Set(currentClue.answerFields.map((f) => f.fieldKey));
        const submittedKeys = Object.keys(dto.answers);
        for (const k of submittedKeys) {
          if (!expectedKeys.has(k)) {
            throw new CryptixHttpException(
              CRYPTIX_ERROR_CODES.INVALID_STRUCTURED_ANSWERS,
              `Unexpected answer field "${k}"`,
              HttpStatus.BAD_REQUEST,
            );
          }
          if (typeof dto.answers[k] !== 'string' || dto.answers[k].length > 512) {
            throw new CryptixHttpException(
              CRYPTIX_ERROR_CODES.INVALID_STRUCTURED_ANSWERS,
              `Invalid answer value for field "${k}"`,
              HttpStatus.BAD_REQUEST,
            );
          }
        }
        for (const f of currentClue.answerFields) {
          if (f.required && (dto.answers[f.fieldKey] === undefined || dto.answers[f.fieldKey].trim().length === 0)) {
            throw new CryptixHttpException(
              CRYPTIX_ERROR_CODES.INVALID_STRUCTURED_ANSWERS,
              `Missing required answer field "${f.label}"`,
              HttpStatus.BAD_REQUEST,
            );
          }
        }

        const variant = await tx.challengeVariant.findUnique({
          where: { teamId_clueId: { teamId, clueId: currentClue.id } },
          include: { answerFields: true },
        });
        if (!variant) {
          throw new CryptixHttpException(
            CRYPTIX_ERROR_CODES.READINESS_FAILED,
            'Assigned challenge variant not found for team',
            HttpStatus.CONFLICT,
          );
        }
        variantId = variant.id;
        submittedAnswersJson = dto.answers;

        const variantFieldMap = new Map(variant.answerFields.map((vf) => [vf.fieldKey, vf]));
        const canonicalMap: Record<string, string> = {};
        let allMatched = true;

        for (const fieldDef of currentClue.answerFields) {
          const rawVal = dto.answers[fieldDef.fieldKey] ?? '';
          const parsed = this.structuredValidator.parseAndCanonicalize(
            rawVal,
            fieldDef.validationType,
            (fieldDef.validationConfig as FieldValidationConfig | null) ?? undefined,
          );
          if (!parsed.ok) {
            allMatched = false;
            canonicalMap[fieldDef.fieldKey] = '';
            continue;
          }
          canonicalMap[fieldDef.fieldKey] = parsed.canonical;

          const vf = variantFieldMap.get(fieldDef.fieldKey);
          if (!vf) {
            allMatched = false;
            continue;
          }
          const digests = Array.isArray(vf.acceptedDigests)
            ? (vf.acceptedDigests as string[])
            : [vf.answerDigest];
          const fieldMatched = this.validationService.verifyVariantField({
            eventId,
            variantId: variant.id,
            clueId: currentClue.id,
            fieldKey: fieldDef.fieldKey,
            validatorVersion: vf.validatorVersion,
            canonicalValue: parsed.canonical,
            acceptedDigests: digests,
          });
          if (!fieldMatched) {
            allMatched = false;
          }
        }

        isCorrect = allMatched;
        normalizedAnswer = JSON.stringify(canonicalMap);
      } else {
        if (!dto.answer) {
          throw new CryptixHttpException(
            CRYPTIX_ERROR_CODES.VALIDATION_ERROR,
            'Answer string is required',
            HttpStatus.BAD_REQUEST,
          );
        }
        normalizedAnswer = this.normalizationService.normalize(
          dto.answer,
          currentClue.answerNormalizationMode,
        );
        isCorrect = this.validationService.verifyAnswer({
          clueId: currentClue.id,
          normalizedAnswer,
          clueMode: currentClue.answerNormalizationMode,
          acceptedAnswers: currentClue.answers,
        });
      }

      const elapsedMilliseconds = this.clockService.computeActiveElapsedMilliseconds(
        event,
        acceptedAt,
      );

      // 9. Persist Submission record
      const submission = await tx.submission.create({
        data: {
          eventId,
          teamId,
          clueId: currentClue.id,
          variantId,
          submittedByMemberId: submittedByMemberId ?? null,
          requestId: dto.requestId,
          submittedAnswer: canonicalPayload,
          submittedAnswersJson: submittedAnswersJson ? (submittedAnswersJson as object) : undefined,
          normalizedAnswer,
          isCorrect,
          resultStatus: isCorrect
            ? SubmissionResultStatus.CORRECT
            : SubmissionResultStatus.INCORRECT,
          submittedAt: acceptedAt,
          elapsedMilliseconds,
        },
      });

      if (!isCorrect) {
        await tx.team.update({
          where: { id: teamId },
          data: {
            startedAt: team.startedAt ?? acceptedAt,
            lastActiveAt: acceptedAt,
            lastIncorrectSubmissionAt: acceptedAt,
            status: team.status === TeamStatus.REGISTERED ? TeamStatus.ACTIVE : team.status,
          },
        });

        return {
          result: 'INCORRECT',
          submissionId: submission.id,
          requestId: submission.requestId,
          submittedAt: acceptedAt.toISOString(),
          awardedPoints: 0,
          score: team.score,
          currentClueOrder: team.currentClueOrder,
        };
      }

      // 10. Compute effective solving duration (excluding overlapping pauses) & create immutable Solve record
      const releaseAnchor = currentClue.releasedAt ?? event.startedAt ?? acceptedAt;
      const overlappingPauses = await tx.eventPause.findMany({
        where: { eventId, pausedAt: { lt: acceptedAt } },
        select: { pausedAt: true, resumedAt: true },
      });
      let overlapPauseMs = 0;
      for (const p of overlappingPauses) {
        const ps = p.pausedAt.getTime();
        const pe = (p.resumedAt ?? acceptedAt).getTime();
        const ov = Math.min(acceptedAt.getTime(), pe) - Math.max(releaseAnchor.getTime(), ps);
        if (ov > 0) overlapPauseMs += ov;
      }
      const effectiveSolveDurationMs = Math.max(
        0,
        acceptedAt.getTime() - releaseAnchor.getTime() - overlapPauseMs,
      );

      await tx.solve.create({
        data: {
          eventId,
          teamId,
          clueId: currentClue.id,
          submissionId: submission.id,
          awardedPoints: currentClue.points,
          firstCorrectAt: acceptedAt,
          elapsedMilliseconds,
          effectiveSolveDurationMs,
        },
      });

      const updatedTeam = await tx.team.update({
        where: { id: teamId },
        data: {
          score: { increment: currentClue.points },
          currentClueOrder: currentClue.order,
          startedAt: team.startedAt ?? acceptedAt,
          lastActiveAt: acceptedAt,
          status: TeamStatus.ACTIVE,
        },
        select: {
          score: true,
          currentClueOrder: true,
          completedAt: true,
        },
      });

      return {
        result: 'CORRECT',
        submissionId: submission.id,
        requestId: submission.requestId,
        submittedAt: acceptedAt.toISOString(),
        awardedPoints: currentClue.points,
        score: updatedTeam.score,
        currentClueOrder: updatedTeam.currentClueOrder,
      };
    });
  }
}
