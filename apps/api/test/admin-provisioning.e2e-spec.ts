process.env.DATABASE_URL =
  'postgresql://cryptix:cryptix_dev_password@localhost:5433/cryptix_test?schema=public';
process.env.THROTTLE_LIMIT = '10000';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { execFileSync } from 'node:child_process';
import * as path from 'node:path';
import * as cookieParser from 'cookie-parser';
import * as express from 'express';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { ADMIN_SESSION_COOKIE } from '../src/auth/session.service';

function extractCookie(setCookieHeaders: string[] | string | undefined, name: string): string | null {
  if (!setCookieHeaders) return null;
  const list = Array.isArray(setCookieHeaders) ? setCookieHeaders : [setCookieHeaders];
  for (const header of list) {
    const [pair] = header.split(';');
    const eq = pair.indexOf('=');
    if (eq !== -1 && pair.slice(0, eq).trim() === name) {
      return pair.slice(eq + 1).trim();
    }
  }
  return null;
}

function runAdminCli(subcommand: 'create' | 'reset-password' | 'deactivate', stdinInput: string): string {
  const apiDir = path.resolve(__dirname, '..');
  return execFileSync('npx', ['tsx', 'src/cli/admin-cli.ts', subcommand], {
    cwd: apiDir,
    input: stdinInput,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    env: {
      ...process.env,
      DATABASE_URL: 'postgresql://cryptix:cryptix_dev_password@localhost:5433/cryptix_test?schema=public',
    },
  });
}

describe('Administrator Provisioning CLI & Auth Lifecycle (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const testUsername = `cli_e2e_${Date.now()}`;
  const initialPassword = 'CliProvisionPass123!';
  const resetPassword = 'CliRotatedPass456!';

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    app.use(express.json({ limit: '1mb' }));
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    if (prisma) {
      const created = await prisma.adminUser.findUnique({ where: { username: testUsername } });
      if (created) {
        await prisma.session.deleteMany({ where: { adminId: created.id } });
        await prisma.adminAuditLog.deleteMany({ where: { targetId: created.id } });
        await prisma.adminUser.delete({ where: { id: created.id } });
      }
      const leftover = await prisma.adminUser.findUnique({ where: { username: 'cli_verify_admin' } });
      if (leftover) {
        await prisma.session.deleteMany({ where: { adminId: leftover.id } });
        await prisma.adminAuditLog.deleteMany({ where: { targetId: leftover.id } });
        await prisma.adminUser.delete({ where: { id: leftover.id } });
      }
    }
    if (app) {
      await app.close();
    }
  });

  it('provisions admin via CLI, enforces Argon2id auth, rotates password with session revocation, and blocks deactivated admins', async () => {
    const createOut = runAdminCli(
      'create',
      `${testUsername}\n${initialPassword}\n${initialPassword}\n`,
    );
    expect(createOut).toContain(`Administrator "${testUsername}" created`);

    const stored = await prisma.adminUser.findUnique({ where: { username: testUsername } });
    expect(stored).not.toBeNull();
    expect(stored?.passwordHash.startsWith('$argon2id$')).toBe(true);
    expect(stored?.isActive).toBe(true);

    // Wrong password rejected
    await request(app.getHttpServer())
      .post('/api/v1/auth/admin/login')
      .send({ username: testUsername, password: 'WrongPassword999!' })
      .expect(401);

    // Valid login succeeds and grants protected admin endpoint access
    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/admin/login')
      .send({ username: testUsername, password: initialPassword })
      .expect(200);

    const sessionCookie = extractCookie(loginRes.headers['set-cookie'], ADMIN_SESSION_COOKIE);
    expect(sessionCookie).toBeTruthy();

    await request(app.getHttpServer())
      .get('/api/v1/admin/events')
      .set('Cookie', `${ADMIN_SESSION_COOKIE}=${sessionCookie}`)
      .expect(200);

    // Reset password via CLI revokes existing sessions
    const resetOut = runAdminCli(
      'reset-password',
      `${testUsername}\n${resetPassword}\n${resetPassword}\n`,
    );
    expect(resetOut).toContain(`Password reset and active sessions revoked for "${testUsername}"`);

    // Old session cookie is now rejected
    await request(app.getHttpServer())
      .get('/api/v1/admin/events')
      .set('Cookie', `${ADMIN_SESSION_COOKIE}=${sessionCookie}`)
      .expect(401);

    // Old password rejected, new password succeeds
    await request(app.getHttpServer())
      .post('/api/v1/auth/admin/login')
      .send({ username: testUsername, password: initialPassword })
      .expect(401);

    const reLoginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/admin/login')
      .send({ username: testUsername, password: resetPassword })
      .expect(200);

    const newSessionCookie = extractCookie(reLoginRes.headers['set-cookie'], ADMIN_SESSION_COOKIE);
    expect(newSessionCookie).toBeTruthy();

    // Deactivate admin via CLI revokes sessions and blocks login
    const deactivateOut = runAdminCli('deactivate', `${testUsername}\n`);
    expect(deactivateOut).toContain(`Administrator "${testUsername}" deactivated`);

    await request(app.getHttpServer())
      .get('/api/v1/admin/events')
      .set('Cookie', `${ADMIN_SESSION_COOKIE}=${newSessionCookie}`)
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/v1/auth/admin/login')
      .send({ username: testUsername, password: resetPassword })
      .expect(401);
  });
});
