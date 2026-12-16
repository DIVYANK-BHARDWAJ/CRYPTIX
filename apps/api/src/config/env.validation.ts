import { z } from 'zod';

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  API_HOST: z.string().min(1).default('0.0.0.0'),
  FRONTEND_URL: z.string().url(),
  DATABASE_URL: z.string().min(1).refine(
    (val) => val.startsWith('postgresql://') || val.startsWith('postgres://'),
    { message: 'DATABASE_URL must be a valid PostgreSQL connection string' },
  ),
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET must be at least 32 characters'),
  ANSWER_HMAC_SECRET: z.string().min(32, 'ANSWER_HMAC_SECRET must be at least 32 characters'),
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(12),
  COOKIE_DOMAIN: z.string().optional(),
  COOKIE_SAME_SITE: z.enum(['lax', 'none']).default('lax'),
  S3_ENDPOINT: z.string().url(),
  S3_REGION: z.string().min(1).default('us-east-1'),
  S3_BUCKET: z.string().min(1),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  S3_FORCE_PATH_STYLE: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  THROTTLE_TTL_MS: z.coerce.number().int().min(1000).default(60000),
  THROTTLE_LIMIT: z.coerce.number().int().min(1).default(120),
  SIGNED_URL_TTL_SECONDS: z.coerce.number().int().min(10).max(600).default(60),
  MAX_EVIDENCE_FILE_BYTES: z.coerce.number().int().min(1024).default(20 * 1024 * 1024),
  VARIANT_SEED_SECRET: z.string().min(32).optional(),
  REDIS_URL: z.string().url().optional(),
  REDIS_CACHE_MODE: z.enum(['full', 'control-only']).default('full'),
  THROTTLE_STORAGE: z.enum(['redis', 'memory']).default('redis'),
  DIRECT_DATABASE_URL: z.string().optional(),
  MAX_CONCURRENT_ARGON2: z.coerce.number().int().min(1).max(64).default(8),
  LOG_LEVEL: z.enum(['error', 'warn', 'info', 'debug']).default('info'),
  INSTANCE_ROLE: z.enum(['primary', 'standby']).default('primary'),
  INSTANCE_ID: z.string().min(1).default('cryptix-api'),
});

export type EnvConfig = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): EnvConfig {
  const result = envSchema.safeParse(config);
  if (!result.success) {
    const formatted = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${formatted}`);
  }
  return result.data;
}
