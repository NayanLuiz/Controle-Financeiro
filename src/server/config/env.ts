import { z } from 'zod';

const DEFAULT_DEV_SECRET = 'dev-session-secret-must-be-at-least-32-chars!!';

const rawEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  APP_PASSWORD: z.string().optional(),
  SESSION_SECRET: z.string().optional(),
  DATABASE_PATH: z.string().trim().min(1).optional(),
  DATABASE_URL: z.string().trim().min(1).optional(),
  POSTGRES_URL: z.string().trim().min(1).optional(),
  POSTGRES_PRISMA_URL: z.string().trim().min(1).optional(),
  POSTGRES_URL_NON_POOLING: z.string().trim().min(1).optional(),
  ALLOW_PUBLIC_REGISTRATION: z
    .enum(['true', 'false'])
    .optional()
    // Keep `undefined` so loadEnv can default it by environment (on outside
    // production, off in production). A plain `val === 'true'` transform
    // would turn "unset" into `false` and kill the `??` default below.
    .transform((val) => (val === undefined ? undefined : val === 'true')),
  VERCEL: z.string().optional(),
});

export interface AppEnv {
  readonly NODE_ENV: 'development' | 'test' | 'production';
  readonly PORT: number;
  readonly APP_PASSWORD: string;
  readonly SESSION_SECRET: string;
  readonly DATABASE_PATH: string;
  readonly DATABASE_URL?: string;
  /** Self-registration is disabled in production unless explicitly enabled. */
  readonly ALLOW_PUBLIC_REGISTRATION: boolean;
}

function isPlaceholder(value: string, placeholder: string): boolean {
  return value === '' || value === placeholder;
}

export function loadEnv(raw: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = rawEnvSchema.parse(raw);
  const databaseUrl =
    parsed.DATABASE_URL ||
    parsed.POSTGRES_URL ||
    parsed.POSTGRES_PRISMA_URL ||
    parsed.POSTGRES_URL_NON_POOLING ||
    undefined;

  const appPassword = parsed.APP_PASSWORD?.trim() ?? '';
  const sessionSecret = parsed.SESSION_SECRET?.trim() ?? '';

  // Production must never fall back to a well-known password or secret, on any
  // platform (including Vercel). Fail fast instead of serving a public
  // instance protected by `admin123` and a secret published in source code.
  if (parsed.NODE_ENV === 'production') {
    if (appPassword.length < 4 || appPassword === 'change-me-strong-password') {
      throw new Error(
        'APP_PASSWORD must be configured with a non-placeholder password of at least 4 characters in production.',
      );
    }
    if (sessionSecret.length < 32 || sessionSecret === 'change-me-32-chars-minimum-secret-key') {
      throw new Error(
        'SESSION_SECRET must be configured with a non-placeholder secret of at least 32 characters in production.',
      );
    }
  }

  const defaultDbPath = parsed.VERCEL === '1' ? '/tmp/finance.db' : './data/finance.db';

  return {
    NODE_ENV: parsed.NODE_ENV,
    PORT: parsed.PORT,
    APP_PASSWORD:
      !isPlaceholder(appPassword, 'change-me-strong-password') && appPassword.length >= 4
        ? appPassword
        : 'admin123',
    SESSION_SECRET:
      !isPlaceholder(sessionSecret, 'change-me-32-chars-minimum-secret-key') &&
      sessionSecret.length >= 32
        ? sessionSecret
        : DEFAULT_DEV_SECRET,
    DATABASE_PATH: parsed.DATABASE_PATH ?? defaultDbPath,
    DATABASE_URL: databaseUrl,
    ALLOW_PUBLIC_REGISTRATION: parsed.ALLOW_PUBLIC_REGISTRATION ?? parsed.NODE_ENV !== 'production',
  };
}
