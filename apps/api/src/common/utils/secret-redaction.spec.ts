import { redactSensitiveFields } from './secret-redaction';

describe('redactSensitiveFields', () => {
  it('redacts sensitive keys recursively while preserving non-sensitive fields', () => {
    const input = {
      teamCode: 'TEAM-01',
      password: 'secret-password',
      nested: {
        credentialHash: 'argon2-hash',
        answerDigest: 'hmac-digest',
        correctAnswer: 'flag{test}',
        databaseUrl: 'postgresql://user:pass@localhost:5433/db',
        accessKeyId: 'minio-key',
        correlationId: 'abc-123',
      },
    };

    const output = redactSensitiveFields(input) as Record<string, unknown>;
    expect(output.teamCode).toBe('TEAM-01');
    expect(output.password).toBe('[REDACTED]');
    const nested = output.nested as Record<string, unknown>;
    expect(nested.credentialHash).toBe('[REDACTED]');
    expect(nested.answerDigest).toBe('[REDACTED]');
    expect(nested.correctAnswer).toBe('[REDACTED]');
    expect(nested.databaseUrl).toBe('[REDACTED]');
    expect(nested.accessKeyId).toBe('[REDACTED]');
    expect(nested.correlationId).toBe('abc-123');
  });
});
