import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load monorepo root .env if present (never overrides already-set process.env vars)
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

const envSchema = z.object({
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CORS_ORIGIN: z.string().min(1).default('http://localhost:5173'),
  VENDOR_API_URL: z
    .string({
      required_error: 'VENDOR_API_URL is required (e.g. http://localhost:4001).',
    })
    .url('VENDOR_API_URL must be a valid HTTP(S) URL.'),
  VENDOR_API_KEY: z
    .string({
      required_error:
        'VENDOR_API_KEY is required. Copy .env.example to .env or set VENDOR_API_KEY in your environment.',
    })
    .min(1, 'VENDOR_API_KEY cannot be empty.'),
  VENDOR_TIMEOUT_MS: z.coerce.number().int().min(100).max(60_000).default(3000),
});

export interface ApiConfig {
  port: number;
  corsOrigins: string[];
  vendorApiUrl: string;
  vendorApiKey: string;
  vendorTimeoutMs: number;
}

export function loadConfig(rawEnv: NodeJS.ProcessEnv = process.env): ApiConfig {
  const parsed = envSchema.safeParse(rawEnv);
  if (!parsed.success) {
    const messages = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid api configuration:\n${messages}`);
  }

  return {
    port: parsed.data.API_PORT,
    corsOrigins: parsed.data.CORS_ORIGIN.split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    vendorApiUrl: parsed.data.VENDOR_API_URL.replace(/\/+$/, ''),
    vendorApiKey: parsed.data.VENDOR_API_KEY,
    vendorTimeoutMs: parsed.data.VENDOR_TIMEOUT_MS,
  };
}
