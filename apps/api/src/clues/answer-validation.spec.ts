import { ConfigService } from '@nestjs/config';
import { AnswerNormalizationMode } from '@prisma/client';
import { AnswerNormalizationService } from './answer-normalization.service';
import { AnswerValidationService } from './answer-validation.service';
import { EnvConfig } from '../config/env.validation';

describe('AnswerNormalizationService & AnswerValidationService', () => {
  const normService = new AnswerNormalizationService();
  const configMock = {
    get: (key: string) => {
      if (key === 'ANSWER_HMAC_SECRET') return 'test-hmac-secret-at-least-32-characters-long';
      return undefined;
    },
  } as unknown as ConfigService<EnvConfig, true>;
  const valService = new AnswerValidationService(configMock);

  it('normalizes answers according to mode and Unicode NFC', () => {
    expect(normService.normalize('  Café  Zero ', AnswerNormalizationMode.TRIM_CASE_INSENSITIVE)).toBe(
      'café zero',
    );
    expect(normService.normalize('e\u0301', AnswerNormalizationMode.EXACT)).toBe('\u00e9');
    expect(normService.normalize('AB-12_cd!', AnswerNormalizationMode.ALPHANUMERIC_UPPER)).toBe(
      'AB12CD',
    );
    expect(normService.normalize('  KeepSpaces ', AnswerNormalizationMode.CASE_INSENSITIVE)).toBe(
      '  keepspaces ',
    );
  });

  it('rejects empty or oversized answers', () => {
    expect(() =>
      normService.normalize('   ', AnswerNormalizationMode.TRIM_CASE_INSENSITIVE),
    ).toThrow(/Answer cannot be empty/);
    expect(() =>
      normService.normalize('a'.repeat(513), AnswerNormalizationMode.EXACT),
    ).toThrow(/exceeds maximum length/);
  });

  it('validates multiple accepted answers and rejects incorrect or cross-clue digests', () => {
    const clueId = '11111111-1111-1111-1111-111111111111';
    const otherClueId = '22222222-2222-2222-2222-222222222222';
    const mode = AnswerNormalizationMode.TRIM_CASE_INSENSITIVE;

    const acceptedAnswers = [
      { answerDigest: valService.computeDigest(clueId, mode, 'alpha'), normalizationMode: mode },
      { answerDigest: valService.computeDigest(clueId, mode, 'alpha-one'), normalizationMode: mode },
    ];

    expect(
      valService.verifyAnswer({
        clueId,
        normalizedAnswer: 'alpha-one',
        clueMode: mode,
        acceptedAnswers,
      }),
    ).toBe(true);

    expect(
      valService.verifyAnswer({
        clueId,
        normalizedAnswer: 'beta',
        clueMode: mode,
        acceptedAnswers,
      }),
    ).toBe(false);

    // Cross-clue digest isolation
    expect(
      valService.verifyAnswer({
        clueId: otherClueId,
        normalizedAnswer: 'alpha',
        clueMode: mode,
        acceptedAnswers,
      }),
    ).toBe(false);
  });
});
