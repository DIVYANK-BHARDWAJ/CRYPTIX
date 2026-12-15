import { AnswerFieldValidationType } from '@prisma/client';
import { StructuredAnswerValidatorService } from './structured-answer-validator.service';

describe('StructuredAnswerValidatorService', () => {
  const validator = new StructuredAnswerValidatorService();

  it('validates and canonicalizes CASE_INSENSITIVE_IDENTIFIER and ACCEPTED_REPRESENTATIONS', () => {
    expect(
      validator.parseAndCanonicalize('  dep-17 ', AnswerFieldValidationType.CASE_INSENSITIVE_IDENTIFIER),
    ).toEqual({ ok: true, canonical: 'DEP-17' });

    expect(
      validator.parseAndCanonicalize('am-02', AnswerFieldValidationType.ACCEPTED_REPRESENTATIONS),
    ).toEqual({ ok: true, canonical: 'AM-02' });

    expect(
      validator.parseAndCanonicalize('$$bad', AnswerFieldValidationType.CASE_INSENSITIVE_IDENTIFIER).ok,
    ).toBe(false);
  });

  it('validates INTEGER strictly and rejects decimals, NaN, Infinity, and scientific notation', () => {
    expect(validator.parseAndCanonicalize('1,120', AnswerFieldValidationType.INTEGER)).toEqual({
      ok: true,
      canonical: '1120',
    });
    expect(validator.parseAndCanonicalize('7.0', AnswerFieldValidationType.INTEGER).ok).toBe(false);
    expect(validator.parseAndCanonicalize('1e3', AnswerFieldValidationType.INTEGER).ok).toBe(false);
    expect(validator.parseAndCanonicalize('NaN', AnswerFieldValidationType.INTEGER).ok).toBe(false);
    expect(validator.parseAndCanonicalize('Infinity', AnswerFieldValidationType.INTEGER).ok).toBe(false);
  });

  it('normalizes CURRENCY to exact integer minor units without floating-point drift', () => {
    expect(validator.parseAndCanonicalize('4300000', AnswerFieldValidationType.CURRENCY)).toEqual({
      ok: true,
      canonical: '430000000',
    });
    expect(validator.parseAndCanonicalize('INR 43,00,000.00', AnswerFieldValidationType.CURRENCY)).toEqual({
      ok: true,
      canonical: '430000000',
    });
    expect(validator.parseAndCanonicalize('4,300,000', AnswerFieldValidationType.CURRENCY)).toEqual({
      ok: true,
      canonical: '430000000',
    });
    expect(validator.parseAndCanonicalize('4,30,0000', AnswerFieldValidationType.CURRENCY).ok).toBe(false);
  });

  it('validates FIXED_DECIMAL and PERCENTAGE with explicit scale', () => {
    expect(
      validator.parseAndCanonicalize('53.85%', AnswerFieldValidationType.PERCENTAGE, { scale: 2 }),
    ).toEqual({ ok: true, canonical: '53.85' });

    expect(
      validator.parseAndCanonicalize('57', AnswerFieldValidationType.PERCENTAGE, { scale: 2 }),
    ).toEqual({ ok: true, canonical: '57.00' });

    expect(
      validator.parseAndCanonicalize('53.854', AnswerFieldValidationType.FIXED_DECIMAL, { scale: 2 }).ok,
    ).toBe(false);
  });

  it('normalizes UNORDERED_SET order and rejects duplicates or wrong cardinality', () => {
    expect(
      validator.parseAndCanonicalize('S4-S1', AnswerFieldValidationType.UNORDERED_SET, {
        expectedCardinality: 2,
        splitHyphen: true,
      }),
    ).toEqual({ ok: true, canonical: 'S1|S4' });

    expect(
      validator.parseAndCanonicalize('s4, s1', AnswerFieldValidationType.UNORDERED_SET, {
        expectedCardinality: 2,
        splitHyphen: true,
      }),
    ).toEqual({ ok: true, canonical: 'S1|S4' });

    expect(
      validator.parseAndCanonicalize('S1, S1', AnswerFieldValidationType.UNORDERED_SET, {
        expectedCardinality: 2,
      }).ok,
    ).toBe(false);

    expect(
      validator.parseAndCanonicalize('S1', AnswerFieldValidationType.UNORDERED_SET, {
        expectedCardinality: 2,
      }).ok,
    ).toBe(false);
  });
});
