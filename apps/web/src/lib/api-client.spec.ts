import { describe, expect, it } from 'vitest';
import { ApiClientError } from './api-client';
import { cn } from './utils';

describe('frontend foundational utilities', () => {
  it('constructs ApiClientError with statusCode and errorCode', () => {
    const err = new ApiClientError({
      message: 'Unauthorized',
      statusCode: 401,
      errorCode: 'UNAUTHORIZED',
      correlationId: 'corr-1',
    });

    expect(err.statusCode).toBe(401);
    expect(err.errorCode).toBe('UNAUTHORIZED');
    expect(err.correlationId).toBe('corr-1');
  });

  it('merges tailwind classes cleanly', () => {
    expect(cn('px-2 py-1', 'px-4')).toBe('py-1 px-4');
  });
});
