import {
  PrismaClient,
  EventStatus,
  ClueDifficulty,
  ClueStatus,
  AnswerNormalizationMode,
  TeamStatus,
} from '@prisma/client';
import * as argon2 from 'argon2';
import * as crypto from 'crypto';
import {
  AnswerNormalizationMode as SharedNormalizationMode,
  normalizeAnswerCanonical,
} from '@cryptix/shared';

const prisma = new PrismaClient();

function computeAnswerDigest(
  clueId: string,
  mode: AnswerNormalizationMode,
  normalized: string,
  secret: string,
): string {
  return crypto
    .createHmac('sha256', secret)
    .update(`${clueId}:${mode}:${normalized}`, 'utf8')
    .digest('hex');
}

const DEV_CLUES: Array<{
  order: number;
  title: string;
  questionText: string;
  difficulty: ClueDifficulty;
  answers: string[];
}> = [
  {
    order: 1,
    title: '[DEV FIXTURE] Signal Intercept 01',
    questionText: 'Development fixture challenge 01. Submit "genesis" (or "genesis-01") to verify.',
    difficulty: ClueDifficulty.EASY,
    answers: ['genesis', 'genesis-01'],
  },
  {
    order: 2,
    title: '[DEV FIXTURE] Cipher Ledger 02',
    questionText: 'Development fixture challenge 02. Submit "meridian" to verify.',
    difficulty: ClueDifficulty.EASY,
    answers: ['meridian'],
  },
  {
    order: 3,
    title: '[DEV FIXTURE] Packet Fragment 03',
    questionText: 'Development fixture challenge 03. Submit "beacon" to verify.',
    difficulty: ClueDifficulty.EASY,
    answers: ['beacon'],
  },
  {
    order: 4,
    title: '[DEV FIXTURE] Audit Trail 04',
    questionText: 'Development fixture challenge 04. Submit "checksum" to verify.',
    difficulty: ClueDifficulty.MEDIUM,
    answers: ['checksum'],
  },
  {
    order: 5,
    title: '[DEV FIXTURE] Forensic Log 05',
    questionText: 'Development fixture challenge 05. Submit "vector" to verify.',
    difficulty: ClueDifficulty.MEDIUM,
    answers: ['vector'],
  },
  {
    order: 6,
    title: '[DEV FIXTURE] Metadata Trace 06',
    questionText: 'Development fixture challenge 06. Submit "entropy" to verify.',
    difficulty: ClueDifficulty.MEDIUM,
    answers: ['entropy'],
  },
  {
    order: 7,
    title: '[DEV FIXTURE] Binary Echo 07',
    questionText: 'Development fixture challenge 07. Submit "cipher" to verify.',
    difficulty: ClueDifficulty.HARD,
    answers: ['cipher'],
  },
  {
    order: 8,
    title: '[DEV FIXTURE] Archive Hash 08',
    questionText: 'Development fixture challenge 08. Submit "sentinel" to verify.',
    difficulty: ClueDifficulty.HARD,
    answers: ['sentinel'],
  },
  {
    order: 9,
    title: '[DEV FIXTURE] Key Escrow 09',
    questionText: 'Development fixture challenge 09. Submit "horizon" to verify.',
    difficulty: ClueDifficulty.HARD,
    answers: ['horizon'],
  },
  {
    order: 10,
    title: '[DEV FIXTURE] Final Attribution 10',
    questionText: 'Development fixture challenge 10. Submit "apex" to complete the fixture run.',
    difficulty: ClueDifficulty.EXPERT,
    answers: ['apex'],
  },
];

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to run development seed in production environment.');
  }

  const hmacSecret = process.env.ANSWER_HMAC_SECRET;
  if (!hmacSecret || hmacSecret.length < 32) {
    throw new Error('ANSWER_HMAC_SECRET must be set (min 32 chars) before running seed.');
  }

  const devAdminPassword = process.env.DEV_ADMIN_PASSWORD || 'CryptixDevAdmin!2026';
  const devTeamCredential = process.env.DEV_TEAM_CREDENTIAL || 'DEV-TEAM-SECRET-2026';

  const adminPasswordHash = await argon2.hash(devAdminPassword, {
    type: argon2.argon2id,
  });

  const admin = await prisma.adminUser.upsert({
    where: { username: 'dev_superadmin' },
    update: {},
    create: {
      username: 'dev_superadmin',
      passwordHash: adminPasswordHash,
      isActive: true,
    },
  });

  await prisma.adminUser.upsert({
    where: { username: 'dev_viewer' },
    update: {},
    create: {
      username: 'dev_viewer',
      passwordHash: adminPasswordHash,
      isActive: true,
    },
  });

  let event = await prisma.event.findFirst({
    where: { name: 'CRYPTIX Dev Sandbox Event' },
  });

  const now = new Date();
  if (!event) {
    event = await prisma.event.create({
      data: {
        name: 'CRYPTIX Dev Sandbox Event',
        description: 'Development fixture event for local testing. Not for production use.',
        status: EventStatus.LIVE,
        durationSeconds: 3600,
        expectedClueCount: 10,
        startedAt: now,
        endsAt: new Date(now.getTime() + 3600 * 1000),
      },
    });
  } else if (event.expectedClueCount !== 10 || event.status === EventStatus.DRAFT) {
    event = await prisma.event.update({
      where: { id: event.id },
      data: {
        status: EventStatus.LIVE,
        expectedClueCount: 10,
        startedAt: event.startedAt ?? now,
        endsAt: event.endsAt ?? new Date(now.getTime() + 3600 * 1000),
      },
    });
  }

  const teamCredentialHash = await argon2.hash(devTeamCredential, {
    type: argon2.argon2id,
  });

  const devTeams: Array<{ teamCode: string; teamName: string; status: TeamStatus }> = [
    { teamCode: 'DEV-ALPHA', teamName: 'Fixture Alpha', status: TeamStatus.REGISTERED },
    { teamCode: 'DEV-BRAVO', teamName: 'Fixture Bravo', status: TeamStatus.REGISTERED },
    { teamCode: 'DEV-CHARLIE', teamName: 'Fixture Charlie', status: TeamStatus.REGISTERED },
    { teamCode: 'DEV-DISQ', teamName: 'Fixture Disqualified', status: TeamStatus.DISQUALIFIED },
  ];

  for (const t of devTeams) {
    await prisma.team.upsert({
      where: { eventId_teamCode: { eventId: event.id, teamCode: t.teamCode } },
      update: {},
      create: {
        eventId: event.id,
        teamName: t.teamName,
        teamCode: t.teamCode,
        credentialHash: teamCredentialHash,
        status: t.status,
      },
    });
  }

  for (const c of DEV_CLUES) {
    const clue = await prisma.clue.upsert({
      where: { eventId_order: { eventId: event.id, order: c.order } },
      update: {
        status: ClueStatus.PUBLISHED,
      },
      create: {
        eventId: event.id,
        order: c.order,
        title: c.title,
        questionText: c.questionText,
        difficulty: c.difficulty,
        points: 100,
        answerNormalizationMode: AnswerNormalizationMode.TRIM_CASE_INSENSITIVE,
        status: ClueStatus.PUBLISHED,
      },
    });

    for (const rawAns of c.answers) {
      const normalized = normalizeAnswerCanonical(
        rawAns,
        SharedNormalizationMode.TRIM_CASE_INSENSITIVE,
      );
      const digest = computeAnswerDigest(
        clue.id,
        AnswerNormalizationMode.TRIM_CASE_INSENSITIVE,
        normalized,
        hmacSecret,
      );

      await prisma.clueAnswer.upsert({
        where: {
          clueId_answerDigest_normalizationMode: {
            clueId: clue.id,
            answerDigest: digest,
            normalizationMode: AnswerNormalizationMode.TRIM_CASE_INSENSITIVE,
          },
        },
        update: {},
        create: {
          clueId: clue.id,
          answerDigest: digest,
          normalizationMode: AnswerNormalizationMode.TRIM_CASE_INSENSITIVE,
        },
      });
    }

    if (c.order === 1) {
      await prisma.resource.upsert({
        where: { storageKey: `dev-fixtures/${event.id}/clue-01-briefing.txt` },
        update: {},
        create: {
          clueId: clue.id,
          displayName: 'Dev Fixture Briefing Note',
          originalFileName: 'briefing.txt',
          storageKey: `dev-fixtures/${event.id}/clue-01-briefing.txt`,
          mimeType: 'text/plain',
          fileSizeBytes: 1024,
          sha256Checksum: '0'.repeat(64),
        },
      });
    }
  }

  await prisma.adminAuditLog.create({
    data: {
      adminId: admin.id,
      eventId: event.id,
      action: 'DEV_SEED_VERIFIED',
      targetType: 'Event',
      targetId: event.id,
      reason: 'Idempotent local development fixture seed',
    },
  });

  console.log('Development seed completed successfully (10 fixture clues, 4 teams, 2 dev admins).');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
