import "server-only";

import { z } from "zod";

const serverEnvSchema = z.object({
  // --- Required: app won't start without these ---
  DB_HOST: z.string().min(1),
  DB_PORT: z.coerce.number().default(5432),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string().min(1),
  DB_NAME: z.string().min(1),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  UPSTASH_REDIS_REST_URL: z.string().url(),
  UPSTASH_REDIS_REST_TOKEN: z.string().min(1),
  CRON_SECRET: z.string().min(1),
  ENCRYPTION_KEY: z.string().min(32),

  APP_URL: z.string().url(),
  // --- Required for Turnstile hostname validation (FIND-005: prevent hostname bypass) ---
  EXPECTED_HOSTNAME: z.string().min(1),
  CLOUDINARY_API_KEY: z.string().min(1).optional(),
  CLOUDINARY_API_SECRET: z.string().min(1).optional(),
  OPN_SECRET_KEY: z.string().min(1).optional(),
  OPN_WEBHOOK_SECRET: z.string().min(1).optional(),
  STRIPE_SECRET_KEY: z.string().min(1).optional(),
  STRIPE_WEBHOOK_SECRET: z.string().min(1).optional(),
  RESEND_API_KEY: z.string().min(1).optional(),
  TURNSTILE_SECRET_KEY: z.string().min(1).optional(),
  CHANNEX_API_KEY: z.string().min(1).optional(),
});

const parsed = serverEnvSchema.parse(process.env);

export const serverEnv = {
  ...parsed,
  EXPECTED_HOSTNAME: parsed.EXPECTED_HOSTNAME,
  DATABASE_URL: `postgresql://${parsed.DB_USER}:${encodeURIComponent(parsed.DB_PASSWORD)}@${parsed.DB_HOST}:${parsed.DB_PORT}/${parsed.DB_NAME}`,
};
