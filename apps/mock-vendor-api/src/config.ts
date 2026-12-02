import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load monorepo root .env if present (never overrides already-set process.env vars)
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

const envSchema = z
  .object({
    MOCK_VENDOR_PORT: z.coerce.number().int().min(1).max(65535).default(4001),
    MOCK_VENDOR_API_KEY: z
      .string({
        required_error:
          'MOCK_VENDOR_API_KEY is required. Copy .env.example to .env or set MOCK_VENDOR_API_KEY in your environment.',
      })
      .min(1, 'MOCK_VENDOR_API_KEY cannot be empty.'),
    MOCK_FAILURE_RATE: z.coerce.number().min(0).max(1).default(0.15),
    MOCK_TIMEOUT_RATE: z.coerce.number().min(0).max(1).default(0.05),
    MOCK_MIN_LATENCY_MS: z.coerce.number().int().min(0).default(200),
    MOCK_MAX_LATENCY_MS: z.coerce.number().int().min(0).default(500),
    MOCK_TIMEOUT_DELAY_MS: z.coerce.number().int().min(0).default(5000),
  })
  .refine((env) => env.MOCK_MAX_LATENCY_MS >= env.MOCK_MIN_LATENCY_MS, {
    message: 'MOCK_MAX_LATENCY_MS must be >= MOCK_MIN_LATENCY_MS.',
    path: ['MOCK_MAX_LATENCY_MS'],
  });

export interface MockVendorConfig {
  port: number;
  apiKey: string;
  failureRate: number;
  timeoutRate: number;
  minLatencyMs: number;
  maxLatencyMs: number;
  timeoutDelayMs: number;
}

export function loadConfig(rawEnv: NodeJS.ProcessEnv = process.env): MockVendorConfig {
  const parsed = envSchema.safeParse(rawEnv);
  if (!parsed.success) {
    const messages = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid mock-vendor-api configuration:\n${messages}`);
  }

  return {
    port: parsed.data.MOCK_VENDOR_PORT,
    apiKey: parsed.data.MOCK_VENDOR_API_KEY,
    failureRate: parsed.data.MOCK_FAILURE_RATE,
    timeoutRate: parsed.data.MOCK_TIMEOUT_RATE,
    minLatencyMs: parsed.data.MOCK_MIN_LATENCY_MS,
    maxLatencyMs: parsed.data.MOCK_MAX_LATENCY_MS,
    timeoutDelayMs: parsed.data.MOCK_TIMEOUT_DELAY_MS,
  };
}
