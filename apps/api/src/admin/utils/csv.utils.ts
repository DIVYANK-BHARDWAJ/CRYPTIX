import { parse } from 'csv-parse/sync';
import * as crypto from 'crypto';

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;
const CREDENTIAL_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const MAX_TEAM_IMPORT_ROWS = 500;

export interface ParsedTeamCsvRow {
  rowNumber: number;
  teamName: string;
  teamCode: string;
  captainName?: string;
  participantCount?: number;
  externalRef?: string;
}

export interface CsvRowValidationError {
  rowNumber: number;
  teamCode?: string;
  message: string;
}

export interface ParsedTeamsCsvResult {
  validRows: ParsedTeamCsvRow[];
  errors: CsvRowValidationError[];
  totalRows: number;
}

export function normalizeTeamCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function generateTeamCredential(): string {
  const bytes = crypto.randomBytes(12);
  let chars = '';
  for (let i = 0; i < 12; i++) {
    chars += CREDENTIAL_ALPHABET[bytes[i] % CREDENTIAL_ALPHABET.length];
  }
  return `CX-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  let str = String(value);
  if (FORMULA_PREFIX_RE.test(str)) {
    str = `'${str}`;
  }
  if (str.includes('"') || str.includes(',') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvDocument(headers: string[], rows: unknown[][]): string {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  return `${lines.join('\r\n')}\r\n`;
}

export function parseTeamsCsv(csvContent: string): ParsedTeamsCsvResult {
  if (!csvContent || csvContent.trim().length === 0) {
    return {
      validRows: [],
      errors: [{ rowNumber: 0, message: 'CSV content is empty' }],
      totalRows: 0,
    };
  }

  let records: Record<string, string>[];
  try {
    records = parse(csvContent, {
      bom: true,
      columns: true,
      skip_empty_lines: true,
      trim: true,
      relax_quotes: false,
    }) as Record<string, string>[];
  } catch (err) {
    return {
      validRows: [],
      errors: [
        {
          rowNumber: 0,
          message: `Malformed CSV: ${err instanceof Error ? err.message : 'parse error'}`,
        },
      ],
      totalRows: 0,
    };
  }

  if (records.length === 0) {
    return {
      validRows: [],
      errors: [{ rowNumber: 0, message: 'CSV contains no data rows' }],
      totalRows: 0,
    };
  }

  if (records.length > MAX_TEAM_IMPORT_ROWS) {
    return {
      validRows: [],
      errors: [
        {
          rowNumber: 0,
          message: `CSV exceeds maximum limit of ${MAX_TEAM_IMPORT_ROWS} rows`,
        },
      ],
      totalRows: records.length,
    };
  }

  const validRows: ParsedTeamCsvRow[] = [];
  const errors: CsvRowValidationError[] = [];
  const seenCodes = new Set<string>();

  records.forEach((raw, idx) => {
    const rowNumber = idx + 2; // 1-indexed + header row
    const teamName = (raw.teamName ?? '').trim();
    const rawCode = (raw.teamCode ?? '').trim();
    const teamCode = normalizeTeamCode(rawCode);
    const captainName = (raw.captainName ?? '').trim() || undefined;
    const externalRef = (raw.externalRef ?? '').trim() || undefined;
    const rawCount = (raw.participantCount ?? '').trim();

    if (teamName.length < 2 || teamName.length > 120) {
      errors.push({
        rowNumber,
        teamCode: teamCode || undefined,
        message: 'teamName must be 2-120 characters',
      });
      return;
    }

    if (!/^[A-Z0-9_-]{2,64}$/.test(teamCode)) {
      errors.push({
        rowNumber,
        teamCode: teamCode || undefined,
        message: 'teamCode must be 2-64 characters (A-Z, 0-9, _, -)',
      });
      return;
    }

    if (seenCodes.has(teamCode)) {
      errors.push({
        rowNumber,
        teamCode,
        message: `Duplicate teamCode "${teamCode}" within CSV`,
      });
      return;
    }
    seenCodes.add(teamCode);

    let participantCount: number | undefined;
    if (rawCount.length > 0) {
      const parsed = Number(rawCount);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 20) {
        errors.push({
          rowNumber,
          teamCode,
          message: 'participantCount must be an integer between 1 and 20',
        });
        return;
      }
      participantCount = parsed;
    }

    validRows.push({
      rowNumber,
      teamName,
      teamCode,
      captainName: captainName?.slice(0, 120),
      participantCount,
      externalRef: externalRef?.slice(0, 120),
    });
  });

  return {
    validRows,
    errors,
    totalRows: records.length,
  };
}

export async function mapWithBoundedConcurrency<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function worker(): Promise<void> {
    while (nextIndex < items.length) {
      const current = nextIndex++;
      results[current] = await fn(items[current]);
    }
  }

  const workers = Array.from(
    { length: Math.min(concurrency, Math.max(1, items.length)) },
    () => worker(),
  );
  await Promise.all(workers);
  return results;
}
