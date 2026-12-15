import { HttpStatus, Injectable } from '@nestjs/common';
import { AnswerNormalizationMode } from '@prisma/client';
import {
  AnswerNormalizationMode as SharedNormalizationMode,
  COMPETITION_DEFAULTS,
  CRYPTIX_ERROR_CODES,
  normalizeAnswerCanonical,
} from '@cryptix/shared';
import { CryptixHttpException } from '../common/exceptions/cryptix.exception';

@Injectable()
export class AnswerNormalizationService {
  normalize(rawAnswer: string, mode: AnswerNormalizationMode): string {
    if (typeof rawAnswer !== 'string') {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.INVALID_ANSWER,
        'Answer must be a string',
        HttpStatus.BAD_REQUEST,
      );
    }

    if (rawAnswer.length > COMPETITION_DEFAULTS.MAX_ANSWER_LENGTH) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.INVALID_ANSWER,
        `Answer exceeds maximum length of ${COMPETITION_DEFAULTS.MAX_ANSWER_LENGTH} characters`,
        HttpStatus.BAD_REQUEST,
      );
    }

    const normalized = normalizeAnswerCanonical(
      rawAnswer,
      mode as unknown as SharedNormalizationMode,
    );

    if (normalized.length === 0) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.INVALID_ANSWER,
        'Answer cannot be empty',
        HttpStatus.BAD_REQUEST,
      );
    }

    return normalized;
  }
}
