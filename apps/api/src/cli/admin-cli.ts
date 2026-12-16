import { AuditActorType, PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import * as readline from 'node:readline';

const prisma = new PrismaClient();

const nonTtyLineIterator = !process.stdin.isTTY
  ? readline.createInterface({ input: process.stdin, crlfDelay: Infinity })[Symbol.asyncIterator]()
  : null;

async function readNonTtyLine(question: string): Promise<string> {
  process.stdout.write(question);
  if (!nonTtyLineIterator) {
    return '';
  }
  const next = await nonTtyLineIterator.next();
  return next.done ? '' : String(next.value).trim();
}

function promptLine(question: string): Promise<string> {
  if (!process.stdin.isTTY) {
    return readNonTtyLine(question);
  }
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

function promptHidden(question: string): Promise<string> {
  if (!process.stdin.isTTY) {
    return readNonTtyLine(question);
  }
  return new Promise((resolve) => {
    const stdin = process.stdin;
    const stdout = process.stdout;
    stdout.write(question);

    let value = '';
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');

    const onData = (ch: string) => {
      if (ch === '\r' || ch === '\n' || ch === '\u0004') {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.removeListener('data', onData);
        stdout.write('\n');
        resolve(value);
      } else if (ch === '\u0003') {
        stdin.setRawMode(false);
        process.exit(130);
      } else if (ch === '\u007f' || ch === '\b') {
        if (value.length > 0) {
          value = value.slice(0, -1);
        }
      } else {
        value += ch;
      }
    };

    stdin.on('data', onData);
  });
}

function validateUsername(username: string): string {
  const normalized = username.trim();
  if (!/^[a-zA-Z0-9_-]{3,80}$/.test(normalized)) {
    throw new Error('Username must be 3-80 characters (letters, digits, _, -).');
  }
  return normalized;
}

function validatePassword(password: string): string {
  if (password.length < 12 || password.length > 128) {
    throw new Error('Password must be 12-128 characters.');
  }
  return password;
}

async function createAdmin(): Promise<void> {
  const username = validateUsername(await promptLine('Administrator username: '));
  const existing = await prisma.adminUser.findUnique({ where: { username } });
  if (existing) {
    throw new Error(`Administrator "${username}" already exists.`);
  }

  const password = validatePassword(await promptHidden('Password (min 12 chars, hidden): '));
  const confirm = await promptHidden('Confirm password: ');
  if (password !== confirm) {
    throw new Error('Passwords do not match.');
  }

  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const created = await prisma.adminUser.create({
    data: {
      username,
      passwordHash,
      isActive: true,
    },
  });

  await prisma.adminAuditLog.create({
    data: {
      actorType: AuditActorType.SYSTEM,
      adminId: null,
      action: 'ADMIN_PROVISIONED',
      targetType: 'AdminUser',
      targetId: created.id,
      changes: { username: created.username },
      reason: 'CLI provisioning',
    },
  });

  console.log(`Administrator "${created.username}" created (id: ${created.id}).`);
}

async function resetPassword(): Promise<void> {
  const username = validateUsername(await promptLine('Administrator username: '));
  const admin = await prisma.adminUser.findUnique({ where: { username } });
  if (!admin) {
    throw new Error(`Administrator "${username}" not found.`);
  }

  const password = validatePassword(await promptHidden('New password (min 12 chars, hidden): '));
  const confirm = await promptHidden('Confirm new password: ');
  if (password !== confirm) {
    throw new Error('Passwords do not match.');
  }

  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.adminUser.update({
      where: { id: admin.id },
      data: { passwordHash },
    });
    await tx.session.updateMany({
      where: { adminId: admin.id, revokedAt: null },
      data: { revokedAt: now },
    });
    await tx.adminAuditLog.create({
      data: {
        actorType: AuditActorType.SYSTEM,
        adminId: null,
        action: 'ADMIN_PASSWORD_RESET',
        targetType: 'AdminUser',
        targetId: admin.id,
        changes: { username: admin.username, sessionsRevoked: true },
        reason: 'CLI password reset',
      },
    });
  });

  console.log(`Password reset and active sessions revoked for "${admin.username}".`);
}

async function deactivateAdmin(): Promise<void> {
  const username = validateUsername(await promptLine('Administrator username to deactivate: '));
  const admin = await prisma.adminUser.findUnique({ where: { username } });
  if (!admin) {
    throw new Error(`Administrator "${username}" not found.`);
  }

  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.adminUser.update({
      where: { id: admin.id },
      data: { isActive: false },
    });
    await tx.session.updateMany({
      where: { adminId: admin.id, revokedAt: null },
      data: { revokedAt: now },
    });
    await tx.adminAuditLog.create({
      data: {
        actorType: AuditActorType.SYSTEM,
        adminId: null,
        action: 'ADMIN_DEACTIVATED',
        targetType: 'AdminUser',
        targetId: admin.id,
        changes: { username: admin.username, isActive: false },
        reason: 'CLI deactivation',
      },
    });
  });

  console.log(`Administrator "${admin.username}" deactivated and all sessions revoked.`);
}

async function main(): Promise<void> {
  const command = process.argv[2];
  if (command === 'create') {
    await createAdmin();
  } else if (command === 'reset-password') {
    await resetPassword();
  } else if (command === 'deactivate') {
    await deactivateAdmin();
  } else {
    throw new Error('Usage: admin-cli.ts <create|reset-password|deactivate>');
  }
}

main()
  .catch((err: unknown) => {
    console.error('Admin CLI error:', err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
