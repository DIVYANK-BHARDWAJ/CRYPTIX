import {
  buildCsvDocument,
  escapeCsvCell,
  generateTeamCredential,
  mapWithBoundedConcurrency,
  normalizeTeamCode,
  parseTeamsCsv,
} from './utils/csv.utils';

describe('Admin CSV & Credential Utilities', () => {
  it('normalizes team codes and generates distinct high-entropy credentials', () => {
    expect(normalizeTeamCode('  orion-01 ')).toBe('ORION-01');
    const creds = new Set(Array.from({ length: 20 }, () => generateTeamCredential()));
    expect(creds.size).toBe(20);
    for (const c of creds) {
      expect(c).toMatch(/^CX-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    }
  });

  it('parses UTF-8 BOM and quoted commas while rejecting duplicates and invalid rows', () => {
    const csv =
      '\uFEFFteamName,teamCode,participantCount\n' +
      '"Team, Alpha",alpha-01,3\n' +
      'Team Beta,BETA-02,4\n' +
      'Duplicate Alpha,ALPHA-01,2\n';

    const result = parseTeamsCsv(csv);
    expect(result.validRows).toHaveLength(2);
    expect(result.validRows[0].teamName).toBe('Team, Alpha');
    expect(result.validRows[0].teamCode).toBe('ALPHA-01');
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].message).toMatch(/Duplicate teamCode/);
  });

  it('neutralizes spreadsheet formula injection in CSV exports', () => {
    expect(escapeCsvCell('=CMD()')).toBe("'=CMD()");
    expect(escapeCsvCell('+1+1')).toBe("'+1+1");
    expect(escapeCsvCell('-2+3')).toBe("'-2+3");
    expect(escapeCsvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    const doc = buildCsvDocument(['name', 'note'], [['=HYPERLINK("x")', 'normal, text']]);
    expect(doc).toContain("'=HYPERLINK(");
    expect(doc).toContain('"normal, text"');
  });

  it('executes async work with bounded concurrency', async () => {
    let active = 0;
    let maxActive = 0;
    const out = await mapWithBoundedConcurrency([1, 2, 3, 4, 5, 6], 2, async (n) => {
      active++;
      maxActive = Math.max(maxActive, active);
      await new Promise((r) => setTimeout(r, 10));
      active--;
      return n * 2;
    });

    expect(maxActive).toBeLessThanOrEqual(2);
    expect(out).toEqual([2, 4, 6, 8, 10, 12]);
  });
});
