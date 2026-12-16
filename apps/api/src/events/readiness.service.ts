import { HttpStatus, Injectable } from '@nestjs/common';
import { ClueStatus, EventStatus, RegistrationStatus, TeamMemberStatus, TeamStatus } from '@prisma/client';
import {
  CRYPTIX_ERROR_CODES,
  ReadinessCheckItem,
  ReadinessReportDto,
} from '@cryptix/shared';
import { PrismaService } from '../prisma/prisma.service';
import { S3StorageService } from '../resources/s3-storage.service';
import { CryptixHttpException } from '../common/exceptions/cryptix.exception';

@Injectable()
export class ReadinessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly s3Storage: S3StorageService,
  ) {}

  async evaluateReadiness(eventId: string): Promise<ReadinessReportDto> {
    const event = await this.prisma.event.findUnique({
      where: { id: eventId },
      include: {
        clues: {
          orderBy: { order: 'asc' },
          include: {
            answers: { select: { id: true } },
            answerFields: { select: { id: true, fieldKey: true } },
            resources: { select: { id: true, storageKey: true, mimeType: true } },
          },
        },
        teams: {
          select: {
            id: true,
            teamName: true,
            status: true,
            credentialHash: true,
            inviteCodeHash: true,
            _count: {
              select: {
                members: { where: { status: TeamMemberStatus.ACTIVE } },
              },
            },
          },
        },
        contentGenerationJobs: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    if (!event) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.EVENT_NOT_FOUND,
        'Event not found',
        HttpStatus.NOT_FOUND,
      );
    }

    const checks: ReadinessCheckItem[] = [];

    // 1. Event name & configuration
    const validName = event.name.trim().length > 0;
    checks.push({
      code: 'EVENT_NAME',
      status: validName ? 'PASS' : 'FAIL',
      blocking: true,
      message: validName ? 'Event name is configured' : 'Event name is missing',
    });

    const validDuration = event.durationSeconds >= 60 && event.durationSeconds <= 86400;
    checks.push({
      code: 'EVENT_DURATION',
      status: validDuration ? 'PASS' : 'FAIL',
      blocking: true,
      message: validDuration
        ? `Duration configured (${event.durationSeconds}s)`
        : 'Duration must be between 60 and 86400 seconds',
    });

    const validExpectedCount = event.expectedClueCount >= 1;
    checks.push({
      code: 'EXPECTED_CLUE_COUNT',
      status: validExpectedCount ? 'PASS' : 'FAIL',
      blocking: true,
      message: validExpectedCount
        ? `Expected clue count: ${event.expectedClueCount}`
        : 'Expected clue count must be at least 1',
    });

    // 2. Event not already started & no conflicting active event
    const notStarted =
      event.status === EventStatus.DRAFT || event.status === EventStatus.READY;
    checks.push({
      code: 'EVENT_NOT_STARTED',
      status: notStarted ? 'PASS' : 'FAIL',
      blocking: true,
      message: notStarted
        ? `Event status is ${event.status}`
        : `Event is already ${event.status}`,
    });

    const conflictingActive = await this.prisma.event.findFirst({
      where: {
        id: { not: event.id },
        status: { in: [EventStatus.LIVE, EventStatus.PAUSED] },
      },
      select: { id: true, name: true },
    });
    checks.push({
      code: 'NO_ACTIVE_CONFLICT',
      status: conflictingActive ? 'FAIL' : 'PASS',
      blocking: true,
      message: conflictingActive
        ? `Another competition is currently active: "${conflictingActive.name}"`
        : 'No conflicting active competition',
    });

    // 3. Teams & qualification count
    const eligibleTeams = event.teams.filter(
      (t) => t.status !== TeamStatus.DISQUALIFIED,
    );
    const hasTeams = eligibleTeams.length > 0;
    checks.push({
      code: 'TEAMS_REGISTERED',
      status: hasTeams ? 'PASS' : 'FAIL',
      blocking: true,
      message: hasTeams
        ? `${eligibleTeams.length} eligible team(s) registered`
        : 'At least 1 eligible team must be registered',
    });

    const validCredentials = event.teams.every((t) => t.credentialHash.length > 0);
    checks.push({
      code: 'TEAM_CREDENTIALS',
      status: validCredentials ? 'PASS' : 'FAIL',
      blocking: true,
      message: validCredentials
        ? 'All registered teams have credential hashes'
        : 'One or more teams lack credential hashes',
    });

    const validQualCount =
      event.qualificationCount >= 1 &&
      (!hasTeams || event.qualificationCount <= eligibleTeams.length);
    checks.push({
      code: 'QUALIFICATION_COUNT',
      status: validQualCount ? 'PASS' : 'FAIL',
      blocking: true,
      message: validQualCount
        ? `Qualification count (${event.qualificationCount}) is valid`
        : 'Qualification count must be between 1 and eligible team count',
    });

    const regNotOpen = event.registrationStatus !== RegistrationStatus.OPEN;
    checks.push({
      code: 'REGISTRATION_FROZEN',
      status: regNotOpen ? 'PASS' : 'FAIL',
      blocking: true,
      message: regNotOpen
        ? `Registration status is ${event.registrationStatus}`
        : 'Registration is still OPEN; freeze registration before preparing the event',
    });

    const selfRegTeams = eligibleTeams.filter(
      (t) => t.inviteCodeHash !== null || t._count.members > 0,
    );
    const invalidSizeTeams = selfRegTeams.filter(
      (t) => t._count.members < event.minTeamSize || t._count.members > event.maxTeamSize,
    );
    checks.push({
      code: 'TEAM_MEMBERSHIP_SIZES',
      status: invalidSizeTeams.length === 0 ? 'PASS' : 'FAIL',
      blocking: true,
      message:
        invalidSizeTeams.length === 0
          ? selfRegTeams.length > 0
            ? `All ${selfRegTeams.length} self-registered team(s) satisfy team size (${event.minTeamSize}-${event.maxTeamSize})`
            : 'Legacy team provisioning mode (no self-registered member size violations)'
          : `${invalidSizeTeams.length} team(s) violate configured size bounds (${event.minTeamSize}-${event.maxTeamSize}): ${invalidSizeTeams.slice(0, 3).map((t) => t.teamName).join(', ')}`,
    });

    const totalActiveMembers = eligibleTeams.reduce((acc, t) => acc + t._count.members, 0);
    const withinTeamCap =
      event.maxRegisteredTeams === null || eligibleTeams.length <= event.maxRegisteredTeams;
    const withinParticipantCap =
      event.maxTotalParticipants === null || totalActiveMembers <= event.maxTotalParticipants;
    checks.push({
      code: 'REGISTRATION_CAPACITY',
      status: withinTeamCap && withinParticipantCap ? 'PASS' : 'FAIL',
      blocking: true,
      message:
        withinTeamCap && withinParticipantCap
          ? `Registered capacity within bounds (${eligibleTeams.length} teams, ${totalActiveMembers} active members)`
          : 'Registered teams or active participants exceed configured event limits',
    });

    // 4. Clues: count, publication, contiguous orders, content, answers
    const publishedClues = event.clues.filter((c) => c.status === ClueStatus.PUBLISHED);
    const exactClueCount = publishedClues.length === event.expectedClueCount;
    checks.push({
      code: 'CLUE_COUNT',
      status: exactClueCount ? 'PASS' : 'FAIL',
      blocking: true,
      message: `${publishedClues.length} of ${event.expectedClueCount} required clues published`,
    });

    const contiguousOrders =
      publishedClues.length === event.expectedClueCount &&
      publishedClues.every((c, idx) => c.order === idx + 1);
    checks.push({
      code: 'CLUE_ORDER_CONTIGUOUS',
      status: contiguousOrders ? 'PASS' : 'FAIL',
      blocking: true,
      message: contiguousOrders
        ? `Published clue orders are contiguous (1..${event.expectedClueCount})`
        : 'Published clue orders must be contiguous starting at 1',
    });

    const invalidContentClues = publishedClues.filter(
      (c) => c.title.trim().length === 0 || c.questionText.trim().length === 0 || c.points <= 0,
    );
    checks.push({
      code: 'CLUE_CONTENT',
      status: invalidContentClues.length === 0 ? 'PASS' : 'FAIL',
      blocking: true,
      message:
        invalidContentClues.length === 0
          ? 'All published challenges have valid titles, questions, and points'
          : `Challenges with invalid content: ${invalidContentClues.map((c) => c.order).join(', ')}`,
    });

    const usesStructuredVariants = publishedClues.some((c) => c.answerFields.length > 0);

    if (usesStructuredVariants) {
      const missingFields = publishedClues.filter((c) => c.answerFields.length === 0);
      checks.push({
        code: 'CLUE_ANSWERS',
        status: missingFields.length === 0 ? 'PASS' : 'FAIL',
        blocking: true,
        message:
          missingFields.length === 0
            ? 'All published challenges have structured answer fields configured'
            : `Challenges missing structured answer fields: ${missingFields.map((c) => c.order).join(', ')}`,
      });

      const latestJob = event.contentGenerationJobs[0];
      const jobBlocking =
        latestJob &&
        (latestJob.status === 'PENDING' ||
          latestJob.status === 'RUNNING' ||
          latestJob.status === 'FAILED');
      checks.push({
        code: 'VARIANT_GENERATION_JOBS',
        status: jobBlocking ? 'FAIL' : 'PASS',
        blocking: true,
        message: jobBlocking
          ? `Content generation job is ${latestJob.status}`
          : 'No pending or failed content generation jobs',
      });

      const variants = await this.prisma.challengeVariant.findMany({
        where: {
          eventId: event.id,
          teamId: { in: eligibleTeams.map((t) => t.id) },
          clueId: { in: publishedClues.map((c) => c.id) },
        },
        include: {
          answerFields: { select: { id: true } },
          resources: {
            select: {
              id: true,
              storageKey: true,
              mimeType: true,
              verificationStatus: true,
            },
          },
        },
      });

      const expectedVariantTotal = eligibleTeams.length * publishedClues.length;
      const verifiedVariants = variants.filter((v) => v.verified);
      const variantsComplete =
        eligibleTeams.length > 0 && verifiedVariants.length === expectedVariantTotal;
      checks.push({
        code: 'TEAM_VARIANTS_COMPLETE',
        status: variantsComplete ? 'PASS' : 'FAIL',
        blocking: true,
        message: variantsComplete
          ? `All ${expectedVariantTotal} team challenge variants generated and verified`
          : `Only ${verifiedVariants.length} of ${expectedVariantTotal} team variants are verified`,
      });

      const invalidResourceCountVariants = variants.filter((v) => v.resources.length !== 4);
      const audioResources = variants.flatMap((v) =>
        v.resources.filter((r) => r.mimeType.startsWith('audio/')),
      );
      const unverifiedVariantResources = variants.flatMap((v) =>
        v.resources.filter((r) => r.verificationStatus !== 'VERIFIED'),
      );

      checks.push({
        code: 'NO_AUDIO_RESOURCES',
        status: audioResources.length === 0 ? 'PASS' : 'FAIL',
        blocking: true,
        message:
          audioResources.length === 0
            ? 'Zero audio resources present'
            : `${audioResources.length} prohibited audio resource(s) detected`,
      });

      const resourceMetaOk =
        variantsComplete &&
        invalidResourceCountVariants.length === 0 &&
        unverifiedVariantResources.length === 0;
      checks.push({
        code: 'EVIDENCE_MISSING',
        status: resourceMetaOk ? 'PASS' : 'FAIL',
        blocking: true,
        message: resourceMetaOk
          ? 'Every variant has exactly 4 verified evidence resources'
          : `${invalidResourceCountVariants.length} variant(s) do not have 4 resources; ${unverifiedVariantResources.length} unverified`,
      });

      if (resourceMetaOk) {
        const sampleKeys = variants.flatMap((v) => v.resources.map((r) => r.storageKey));
        const missingKeys: string[] = [];
        const batchSize = 25;
        for (let i = 0; i < sampleKeys.length; i += batchSize) {
          const chunk = sampleKeys.slice(i, i + batchSize);
          await Promise.all(
            chunk.map(async (key) => {
              const exists = await this.s3Storage.objectExists(key);
              if (!exists) missingKeys.push(key);
            }),
          );
        }
        checks.push({
          code: 'EVIDENCE_OBJECTS_VERIFIED',
          status: missingKeys.length === 0 ? 'PASS' : 'FAIL',
          blocking: true,
          message:
            missingKeys.length === 0
              ? `All ${sampleKeys.length} variant evidence objects verified in private storage`
              : `${missingKeys.length} variant evidence object(s) missing in storage`,
        });
      }
    } else {
      const missingAnswers = publishedClues.filter((c) => c.answers.length === 0);
      checks.push({
        code: 'CLUE_ANSWERS',
        status: missingAnswers.length === 0 ? 'PASS' : 'FAIL',
        blocking: true,
        message:
          missingAnswers.length === 0
            ? 'All published challenges have configured accepted answers'
            : `Challenges missing accepted answers: ${missingAnswers.map((c) => c.order).join(', ')}`,
      });

      // 5. Evidence resources & staged S3 object existence checks (outside DB lock)
      const missingResourceRecords = publishedClues.filter((c) => c.resources.length === 0);
      if (missingResourceRecords.length > 0) {
        checks.push({
          code: 'EVIDENCE_MISSING',
          status: 'FAIL',
          blocking: true,
          message: `Challenges missing evidence resources: ${missingResourceRecords.map((c) => c.order).join(', ')}`,
        });
      } else {
        const missingStorageKeys: string[] = [];
        await Promise.all(
          publishedClues.flatMap((c) =>
            c.resources.map(async (r) => {
              const exists = await this.s3Storage.objectExists(r.storageKey);
              if (!exists) {
                missingStorageKeys.push(`Challenge ${c.order} (${r.storageKey})`);
              }
            }),
          ),
        );
        checks.push({
          code: 'EVIDENCE_OBJECTS_VERIFIED',
          status: missingStorageKeys.length === 0 ? 'PASS' : 'FAIL',
          blocking: true,
          message:
            missingStorageKeys.length === 0
              ? 'All challenge evidence objects verified in private storage'
              : `Unverified or missing evidence objects: ${missingStorageKeys.join('; ')}`,
        });
      }
    }

    const ready = checks.every((c) => !c.blocking || c.status === 'PASS');

    return {
      eventId: event.id,
      ready,
      checkedAt: new Date().toISOString(),
      checks,
    };
  }
}
