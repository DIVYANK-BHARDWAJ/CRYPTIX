import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AnswerNormalizationMode } from '@prisma/client';
import * as crypto from 'crypto';
import { EnvConfig } from '../config/env.validation';

export interface ClueAnswerDigestRecord {
  answerDigest: string;
  normalizationMode: AnswerNormalizationMode;
}

@Injectable()
export class AnswerValidationService {
  private readonly hmacSecret: string;

  constructor(private readonly configService: ConfigService<EnvConfig, true>) {
    this.hmacSecret = this.configService.get('ANSWER_HMAC_SECRET', { infer: true });
  }

  /**
   * Computes a domain-separated keyed HMAC-SHA256 digest binding the clueId,
   * normalization mode, and normalized answer so digests cannot be reused
   * across clues or normalization policies.
   */
  computeDigest(
    clueId: string,
    normalizationMode: AnswerNormalizationMode,
    normalizedAnswer: string,
  ): string {
    const payload = `${clueId}:${normalizationMode}:${normalizedAnswer}`;
    return crypto
      .createHmac('sha256', this.hmacSecret)
      .update(payload, 'utf8')
      .digest('hex');
  }

  verifyAnswer(params: {
    clueId: string;
    normalizedAnswer: string;
    clueMode: AnswerNormalizationMode;
    acceptedAnswers: ClueAnswerDigestRecord[];
  }): boolean {
    let matched = false;

    for (const candidate of params.acceptedAnswers) {
      const mode = candidate.normalizationMode ?? params.clueMode;
      const computedHex = this.computeDigest(params.clueId, mode, params.normalizedAnswer);
      const computedBuf = Buffer.from(computedHex, 'hex');
      const expectedBuf = Buffer.from(candidate.answerDigest, 'hex');

      if (
        computedBuf.length === expectedBuf.length &&
        crypto.timingSafeEqual(computedBuf, expectedBuf)
      ) {
        matched = true;
      }
    }

    return matched;
  }

  /**
   * Computes a domain-separated keyed HMAC-SHA256 digest binding the eventId,
   * variantId, clueId, fieldKey, validatorVersion, and canonical normalized value.
   */
  computeVariantFieldDigest(params: {
    eventId: string;
    variantId: string;
    clueId: string;
    fieldKey: string;
    validatorVersion: number;
    canonicalValue: string;
  }): string {
    const payload = [
      'variant-field',
      params.eventId,
      params.variantId,
      params.clueId,
      params.fieldKey,
      `v${params.validatorVersion}`,
      params.canonicalValue,
    ].join('|');
    return crypto
      .createHmac('sha256', this.hmacSecret)
      .update(payload, 'utf8')
      .digest('hex');
  }

  verifyVariantField(params: {
    eventId: string;
    variantId: string;
    clueId: string;
    fieldKey: string;
    validatorVersion: number;
    canonicalValue: string;
    acceptedDigests: string[];
  }): boolean {
    const computedHex = this.computeVariantFieldDigest(params);
    const computedBuf = Buffer.from(computedHex, 'hex');
    let matched = false;

    for (const digest of params.acceptedDigests) {
      const expectedBuf = Buffer.from(digest, 'hex');
      if (
        computedBuf.length === expectedBuf.length &&
        crypto.timingSafeEqual(computedBuf, expectedBuf)
      ) {
        matched = true;
      }
    }

    return matched;
  }
}
