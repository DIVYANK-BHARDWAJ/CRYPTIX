import { Injectable } from '@nestjs/common';
import { AnswerFieldValidationType } from '@prisma/client';

export interface FieldValidationConfig {
  scale?: number;
  expectedCardinality?: number;
  splitHyphen?: boolean;
  min?: number;
  max?: number;
  maxLength?: number;
}

export type ValidationParseResult =
  | { ok: true; canonical: string }
  | { ok: false; reason: string };

@Injectable()
export class StructuredAnswerValidatorService {
  private static readonly MAX_RAW_LENGTH = 512;

  parseAndCanonicalize(
    rawInput: unknown,
    validationType: AnswerFieldValidationType,
    config?: FieldValidationConfig | null,
  ): ValidationParseResult {
    if (typeof rawInput !== 'string') {
      return { ok: false, reason: 'Answer must be a string' };
    }

    const nfc = rawInput.normalize('NFC');
    const maxLen = config?.maxLength ?? StructuredAnswerValidatorService.MAX_RAW_LENGTH;
    if (nfc.length === 0 || nfc.length > maxLen) {
      return { ok: false, reason: 'Answer length is out of bounds' };
    }

    switch (validationType) {
      case AnswerFieldValidationType.EXACT_TEXT: {
        if (nfc.trim().length === 0) {
          return { ok: false, reason: 'Answer cannot be blank' };
        }
        return { ok: true, canonical: nfc };
      }

      case AnswerFieldValidationType.CASE_INSENSITIVE_IDENTIFIER:
      case AnswerFieldValidationType.ACCEPTED_REPRESENTATIONS: {
        const cleaned = nfc.trim().replace(/\s+/g, ' ').toUpperCase();
        if (!/^[A-Z0-9][A-Z0-9 _./-]{0,127}$/.test(cleaned)) {
          return { ok: false, reason: 'Invalid identifier format' };
        }
        return { ok: true, canonical: cleaned };
      }

      case AnswerFieldValidationType.INTEGER: {
        return this.parseStrictInteger(nfc.trim(), config);
      }

      case AnswerFieldValidationType.CURRENCY: {
        return this.parseStrictCurrencyMinorUnits(nfc.trim(), config);
      }

      case AnswerFieldValidationType.FIXED_DECIMAL: {
        const scale = config?.scale ?? 2;
        return this.parseStrictFixedDecimal(nfc.trim(), scale, config);
      }

      case AnswerFieldValidationType.PERCENTAGE: {
        const stripped = nfc.trim().replace(/%$/, '').trim();
        const scale = config?.scale ?? 2;
        return this.parseStrictFixedDecimal(stripped, scale, config);
      }

      case AnswerFieldValidationType.UNORDERED_SET: {
        return this.parseUnorderedSet(nfc.trim(), config);
      }
    }
  }

  private stripValidGroupingCommas(numStr: string): string | null {
    if (!numStr.includes(',')) {
      return numStr;
    }
    const sign = numStr.startsWith('-') ? '-' : '';
    const unsigned = sign ? numStr.slice(1) : numStr;
    const [intPart, fracPart] = unsigned.split('.');
    if (fracPart !== undefined && fracPart.includes(',')) {
      return null;
    }
    const intlRegex = /^\d{1,3}(,\d{3})+$/;
    const indianRegex = /^\d{1,2}(,\d{2})*,\d{3}$/;
    if (!intlRegex.test(intPart) && !indianRegex.test(intPart)) {
      return null;
    }
    const cleanInt = intPart.replace(/,/g, '');
    return sign + cleanInt + (fracPart !== undefined ? `.${fracPart}` : '');
  }

  private parseStrictInteger(
    trimmed: string,
    config?: FieldValidationConfig | null,
  ): ValidationParseResult {
    if (!trimmed || /[eE]|nan|infinity/i.test(trimmed)) {
      return { ok: false, reason: 'Malformed integer' };
    }
    const noCommas = this.stripValidGroupingCommas(trimmed);
    if (noCommas === null || !/^-?\d+$/.test(noCommas)) {
      return { ok: false, reason: 'Expected a valid integer' };
    }
    const val = BigInt(noCommas);
    if (config?.min !== undefined && val < BigInt(Math.trunc(config.min))) {
      return { ok: false, reason: 'Integer below minimum' };
    }
    if (config?.max !== undefined && val > BigInt(Math.trunc(config.max))) {
      return { ok: false, reason: 'Integer above maximum' };
    }
    return { ok: true, canonical: val.toString() };
  }

  private parseStrictCurrencyMinorUnits(
    trimmed: string,
    config?: FieldValidationConfig | null,
  ): ValidationParseResult {
    if (!trimmed || /[eE]|nan|infinity/i.test(trimmed)) {
      return { ok: false, reason: 'Malformed currency amount' };
    }
    const withoutUnit = trimmed
      .replace(/^(INR|RS\.?|₹)\s*/i, '')
      .replace(/\s*(INR|RS\.?)$/i, '')
      .trim();

    const noCommas = this.stripValidGroupingCommas(withoutUnit);
    if (noCommas === null || !/^-?\d+(\.\d{1,2})?$/.test(noCommas)) {
      return { ok: false, reason: 'Expected a valid currency amount' };
    }

    const sign = noCommas.startsWith('-') ? -1n : 1n;
    const unsigned = noCommas.startsWith('-') ? noCommas.slice(1) : noCommas;
    const [intPart, fracPart = ''] = unsigned.split('.');
    const paddedFrac = (fracPart + '00').slice(0, 2);
    const minorUnits = sign * (BigInt(intPart) * 100n + BigInt(paddedFrac));

    if (config?.min !== undefined && minorUnits < BigInt(Math.round(config.min * 100))) {
      return { ok: false, reason: 'Currency amount below minimum' };
    }
    if (config?.max !== undefined && minorUnits > BigInt(Math.round(config.max * 100))) {
      return { ok: false, reason: 'Currency amount above maximum' };
    }
    return { ok: true, canonical: minorUnits.toString() };
  }

  private parseStrictFixedDecimal(
    trimmed: string,
    scale: number,
    config?: FieldValidationConfig | null,
  ): ValidationParseResult {
    if (!trimmed || /[eE]|nan|infinity/i.test(trimmed)) {
      return { ok: false, reason: 'Malformed decimal' };
    }
    const noCommas = this.stripValidGroupingCommas(trimmed);
    if (noCommas === null || !/^-?\d+(\.\d+)?$/.test(noCommas)) {
      return { ok: false, reason: 'Expected a valid decimal number' };
    }

    const sign = noCommas.startsWith('-') ? '-' : '';
    const unsigned = sign ? noCommas.slice(1) : noCommas;
    const [intPart, fracPart = ''] = unsigned.split('.');

    if (fracPart.length > scale) {
      // Allow trailing zeros beyond scale, reject non-zero extra precision
      const extra = fracPart.slice(scale);
      if (/[^0]/.test(extra)) {
        return { ok: false, reason: `Expected at most ${scale} decimal places` };
      }
    }

    const paddedFrac = (fracPart + '0'.repeat(scale)).slice(0, scale);
    const normalizedInt = BigInt(intPart).toString();
    const numeric = Number(`${sign}${normalizedInt}${scale > 0 ? `.${paddedFrac}` : ''}`);

    if (!Number.isFinite(numeric)) {
      return { ok: false, reason: 'Decimal out of range' };
    }
    if (config?.min !== undefined && numeric < config.min) {
      return { ok: false, reason: 'Value below minimum' };
    }
    if (config?.max !== undefined && numeric > config.max) {
      return { ok: false, reason: 'Value above maximum' };
    }

    const isZero = normalizedInt === '0' && /^0*$/.test(paddedFrac);
    const effectiveSign = isZero ? '' : sign;
    return {
      ok: true,
      canonical:
        scale > 0 ? `${effectiveSign}${normalizedInt}.${paddedFrac}` : `${effectiveSign}${normalizedInt}`,
    };
  }

  private parseUnorderedSet(
    trimmed: string,
    config?: FieldValidationConfig | null,
  ): ValidationParseResult {
    if (!trimmed) {
      return { ok: false, reason: 'Set cannot be empty' };
    }

    let rawParts: string[];
    if (/[,;\s|]/.test(trimmed)) {
      rawParts = trimmed.split(/[,;\s|]+/).filter(Boolean);
    } else if (config?.splitHyphen && trimmed.includes('-')) {
      rawParts = trimmed.split('-').filter(Boolean);
    } else {
      rawParts = [trimmed];
    }

    const normalized = rawParts.map((p) => p.trim().toUpperCase());
    for (const token of normalized) {
      if (!/^[A-Z0-9][A-Z0-9._-]{0,63}$/.test(token)) {
        return { ok: false, reason: 'Invalid identifier in set' };
      }
    }

    const unique = new Set(normalized);
    if (unique.size !== normalized.length) {
      return { ok: false, reason: 'Duplicate identifiers are not allowed' };
    }

    if (
      config?.expectedCardinality !== undefined &&
      unique.size !== config.expectedCardinality
    ) {
      return {
        ok: false,
        reason: `Expected exactly ${config.expectedCardinality} unique identifiers`,
      };
    }

    const sorted = Array.from(unique).sort((a, b) => a.localeCompare(b));
    return { ok: true, canonical: sorted.join('|') };
  }
}
