import crypto from 'node:crypto';
import type { RequestHandler } from 'express';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Locals {
      requestId: string;
    }
  }
}

/**
 * Generates a fresh server-side correlation ID on every request (never trusts
 * client-supplied headers to prevent log injection) and emits structured JSON logs.
 */
export function createRequestContextMiddleware(logRequests: boolean): RequestHandler {
  return (req, res, next) => {
    const requestId = crypto.randomUUID();
    res.locals.requestId = requestId;
    res.setHeader('x-request-id', requestId);

    const start = Date.now();
    res.on('finish', () => {
      if (!logRequests) return;
      console.log(
        JSON.stringify({
          level: res.statusCode >= 500 ? 'error' : 'info',
          service: 'api',
          method: req.method,
          path: req.originalUrl,
          statusCode: res.statusCode,
          durationMs: Date.now() - start,
          requestId,
        }),
      );
    });

    next();
  };
}
