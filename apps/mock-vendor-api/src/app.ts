import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type ErrorRequestHandler, type Express } from 'express';
import * as OpenApiValidator from 'express-openapi-validator';
import helmet from 'helmet';
import { verifyApiKey } from './middleware/apiKeyAuth.js';
import { createQuotesRouter, type FaultSimulationOptions } from './routes/quotes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const OPENAPI_SPEC_PATH = path.resolve(
  __dirname,
  '../../../contracts/vendor-commission-api.openapi.yaml',
);

export interface MockVendorAppOptions extends FaultSimulationOptions {
  apiKey: string;
  logRequests?: boolean;
  validateResponses?: boolean;
}

interface OpenApiValidationError extends Error {
  status?: number;
  errors?: Array<{ path?: string; message?: string }>;
}

export function createMockVendorApp(options: MockVendorAppOptions): Express {
  const app = express();
  const isTest = process.env.NODE_ENV === 'test';
  const logRequests = options.logRequests ?? !isTest;

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(express.json({ limit: '16kb' }));

  // Structured JSON logging — deliberately excludes `api-key` and sensitive headers
  app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      if (!logRequests) return;
      console.log(
        JSON.stringify({
          level: res.statusCode >= 500 ? 'error' : 'info',
          service: 'mock-vendor-api',
          method: req.method,
          path: req.originalUrl,
          statusCode: res.statusCode,
          durationMs: Date.now() - start,
          requestId: req.header('x-request-id') ?? null,
        }),
      );
    });
    next();
  });

  // Handle malformed JSON before OpenAPI validation so clients get a clean 400 contract error
  const jsonSyntaxHandler: ErrorRequestHandler = (err, _req, res, next) => {
    if (err instanceof SyntaxError && 'status' in err && err.status === 400) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: 'Request body must be valid JSON.',
      });
      return;
    }
    next(err);
  };
  app.use(jsonSyntaxHandler);

  // Enforce the language-agnostic OpenAPI 3.0 contract directly (no shared TS code with BFF)
  app.use(
    OpenApiValidator.middleware({
      apiSpec: OPENAPI_SPEC_PATH,
      validateRequests: true,
      validateResponses: options.validateResponses ?? false,
      validateSecurity: {
        handlers: {
          ApiKeyAuth: (req) => verifyApiKey(req.header('api-key'), options.apiKey),
        },
      },
    }),
  );

  app.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok', service: 'mock-vendor-api' });
  });

  app.use('/quotes', createQuotesRouter(options));

  const errorHandler: ErrorRequestHandler = (err: OpenApiValidationError, _req, res, _next) => {
    const status = err.status ?? 500;

    if (status === 401 || status === 403) {
      res.status(401).json({
        error: 'UNAUTHORIZED',
        message: 'A valid api-key header is required to access this endpoint.',
      });
      return;
    }

    if (status === 400) {
      const details = (err.errors ?? []).map((item) => ({
        field: (item.path ?? 'body').replace(/^\/body\//, '').replace(/^\//, '') || 'body',
        message: item.message ?? 'Invalid value',
      }));
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: 'Request payload does not match the Commission Quote API contract.',
        ...(details.length > 0 ? { details } : {}),
      });
      return;
    }

    if (status === 404) {
      res.status(404).json({
        error: 'NOT_FOUND',
        message: 'The requested endpoint does not exist.',
      });
      return;
    }

    res.status(500).json({
      error: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected vendor error occurred.',
    });
  };
  app.use(errorHandler);

  return app;
}
