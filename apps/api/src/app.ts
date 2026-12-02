import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { VendorQuoteClient } from './clients/vendorQuoteClient.js';
import { createErrorHandler } from './middleware/errorHandler.js';
import { createRequestContextMiddleware } from './middleware/requestContext.js';
import { createQuotesRouter } from './routes/quotes.js';

export interface ApiAppOptions {
  vendorClient: VendorQuoteClient;
  corsOrigins?: string[];
  logRequests?: boolean;
  logErrors?: boolean;
}

export function createApiApp(options: ApiAppOptions): Express {
  const app = express();
  const isTest = process.env.NODE_ENV === 'test';
  const logRequests = options.logRequests ?? !isTest;
  const logErrors = options.logErrors ?? !isTest;

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    cors({
      origin: options.corsOrigins ?? ['http://localhost:5173'],
      methods: ['GET', 'POST', 'OPTIONS'],
      allowedHeaders: ['Content-Type'],
      exposedHeaders: ['x-request-id'],
    }),
  );
  app.use(express.json({ limit: '16kb' }));
  app.use(createRequestContextMiddleware(logRequests));

  app.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok', service: 'api' });
  });

  // Production extension point: plug internal staff OIDC/JWT auth middleware here
  app.use('/api/quotes', createQuotesRouter(options.vendorClient));

  app.use((_req, res) => {
    res.status(404).json({
      error: 'NOT_FOUND',
      message: 'The requested endpoint does not exist.',
      requestId: res.locals.requestId,
    });
  });

  app.use(createErrorHandler(logErrors));

  return app;
}
