import { validateEnv } from './env.validation';

describe('validateEnv', () => {
  const validEnv = {
    NODE_ENV: 'test',
    API_PORT: '3001',
    API_HOST: '0.0.0.0',
    FRONTEND_URL: 'http://localhost:5173',
    DATABASE_URL: 'postgresql://cryptix:pass@localhost:5432/cryptix_test',
    SESSION_SECRET: 'a'.repeat(32),
    ANSWER_HMAC_SECRET: 'b'.repeat(32),
    S3_ENDPOINT: 'http://localhost:9000',
    S3_REGION: 'us-east-1',
    S3_BUCKET: 'cryptix-evidence',
    S3_ACCESS_KEY_ID: 'minioadmin',
    S3_SECRET_ACCESS_KEY: 'miniosecret',
  };

  it('accepts valid environment configuration', () => {
    const parsed = validateEnv(validEnv);
    expect(parsed.API_PORT).toBe(3001);
    expect(parsed.NODE_ENV).toBe('test');
  });

  it('fails clearly when DATABASE_URL is missing or invalid', () => {
    expect(() =>
      validateEnv({ ...validEnv, DATABASE_URL: 'mysql://localhost/db' }),
    ).toThrow(/Invalid environment configuration/);
  });

  it('fails clearly when SESSION_SECRET is shorter than 32 characters', () => {
    expect(() =>
      validateEnv({ ...validEnv, SESSION_SECRET: 'short' }),
    ).toThrow(/SESSION_SECRET/);
  });

  it('fails clearly when ANSWER_HMAC_SECRET is missing', () => {
    const missing: Record<string, unknown> = { ...validEnv };
    delete missing.ANSWER_HMAC_SECRET;
    expect(() => validateEnv(missing)).toThrow(/ANSWER_HMAC_SECRET/);
  });
});
