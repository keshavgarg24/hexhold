import { z } from 'zod';

const DEV_SECRET = 'development-only-secret-never-use-in-production';

const flag = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true');

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    PORT: z.coerce.number().int().min(0).max(65535).default(3001),
    DATABASE_URL: z.string().url().optional(),
    /** Where the embedded development database lives when DATABASE_URL is unset. */
    DATA_DIR: z.string().default('.data/hexhold'),
    JWT_SECRET: z.string().min(32).default(DEV_SECRET),
    /** Season length of the public world; custom rooms set their own. */
    SEASON_DAYS: z.coerce.number().positive().default(7),
    /** Threads for supply calculations on large territories. Zero keeps it all on one thread. */
    NETWORK_WORKERS: z.coerce.number().int().min(0).max(32).default(2),
    ALLOWED_ORIGINS: z
      .string()
      .default('')
      .transform((v) =>
        v
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    TRUST_PROXY: flag,
    /** A header that carries the visitor's address, such as cf-connecting-ip behind Cloudflare. */
    CLIENT_IP_HEADER: z
      .string()
      .default('')
      .transform((v) => v.trim().toLowerCase() || undefined),
    /** Cloudflare Turnstile keys. Set both to ask browsers to pass its check when signing up or in. */
    TURNSTILE_SITE_KEY: z.string().default(''),
    TURNSTILE_SECRET_KEY: z.string().default(''),
    /** Where the map files are served from, when not by this server, for example a Cloudflare R2 domain. */
    WORLD_PUBLIC_URL: z
      .union([z.literal(''), z.string().url().startsWith('https://')])
      .default('')
      .transform((v) => v.replace(/\/$/, '')),
    /** The map files on this machine, which the game's rules read. */
    WORLD_DIR: z.string().default(''),
    MAX_CONNECTIONS_PER_IP: z.coerce.number().int().positive().default(60),
    /** Live connections the whole server will hold before asking newcomers to wait. */
    MAX_CONNECTIONS: z.coerce.number().int().positive().default(5000),
    /** Difficulty of the sign-up proof of work; 0 turns it off. */
    SIGNUP_WORK_BITS: z.coerce.number().int().min(0).max(24).optional(),
    /** Set to read /metrics; without it the endpoint does not exist. */
    METRICS_TOKEN: z.string().min(16).optional(),
    /** Set to use the operator tools. They answer only requests made on the server itself. */
    OPS_TOKEN: z.string().min(24).optional(),
    /** The Firebase service account file, base64 encoded. Without it, no Firebase notifications are sent. */
    FCM_SERVICE_ACCOUNT: z.string().default(''),
    /** A free Google AI Studio key lets the guide answer in its own words; without it, it quotes the guide. */
    GEMINI_API_KEY: z.string().default(''),
    GUIDE_MODEL: z
      .string()
      .regex(/^[a-z0-9.-]+$/)
      .default('gemini-flash-lite-latest'),
    /** Fingerprints of the Android app's signing certificates, so its links open in the app. */
    ANDROID_CERT_SHA256: z
      .string()
      .default('')
      .transform((v) =>
        v
          .split(',')
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean),
      ),
    /** The oldest phone app this server still works with; older ones are asked to update. */
    MIN_APP_VERSION: z
      .string()
      .regex(/^\d+\.\d+\.\d+$/)
      .default('1.0.0'),
    ACCOUNTS_PER_IP_PER_HOUR: z.coerce.number().int().positive().default(60),
    /** Data requests from one address. A school or office shares one address between many people. */
    API_REQUESTS_PER_IP_PER_MINUTE: z.coerce.number().int().positive().default(1200),
  })
  .superRefine((env, ctx) => {
    if (!!env.TURNSTILE_SITE_KEY !== !!env.TURNSTILE_SECRET_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['TURNSTILE_SECRET_KEY'],
        message: 'and TURNSTILE_SITE_KEY must be set together',
      });
    }
    if (env.NODE_ENV !== 'production') return;
    if (env.JWT_SECRET === DEV_SECRET) {
      ctx.addIssue({ code: 'custom', path: ['JWT_SECRET'], message: 'is required in production' });
    }
    if (!env.DATABASE_URL) {
      ctx.addIssue({ code: 'custom', path: ['DATABASE_URL'], message: 'is required in production' });
    }
  });

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  // Blank means not set: Compose passes every setting it lists, used or not.
  const set = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ''));
  const result = schema.safeParse(set);
  if (result.success) return result.data;
  const problems = result.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ');
  throw new Error(`Invalid configuration: ${problems}`);
}
