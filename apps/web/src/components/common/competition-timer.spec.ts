import { describe, expect, it } from 'vitest';
import { formatCompetitionDuration } from './competition-timer';

describe('formatCompetitionDuration', () => {
  it('formats milliseconds into HH:MM:SS', () => {
    expect(formatCompetitionDuration(0)).toBe('00:00:00');
    expect(formatCompetitionDuration(65_000)).toBe('00:01:05');
    expect(formatCompetitionDuration(3661_000)).toBe('01:01:01');
  });
});
