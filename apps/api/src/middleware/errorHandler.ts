import type { ApiErrorResponse } from '@commission-quote/shared';
import type { ErrorRequestHandler } from 'express';
import { AppError } from '../errors.js';

export function createErrorHandler(logErrors: boolean): ErrorRequestHandler {
  return (err, _req, res, _next) => {
    const requestId = res.locals.requestId;

    if (err instanceof SyntaxError && 'status' in err && err.status === 400) {
      const payload: ApiErrorResponse = {
        error: 'VALIDATION_ERROR',
        message: 'Request body must be valid JSON.',
        requestId,
      };
      res.status(400).json(payload);
      return;
    }

    if (err instanceof AppError) {
      if (logErrors && err.statusCode >= 500) {
        console.error(
          JSON.stringify({
            level: 'error',
            service: 'api',
            requestId,
            errorName: err.name,
            code: err.code,
            message: err.message,
          }),
        );
      }

      const payload: ApiErrorResponse = {
        error: err.code,
        message: err.publicMessage,
        requestId,
        ...(err.details && err.details.length > 0 ? { details: err.details } : {}),
      };
      res.status(err.statusCode).json(payload);
      return;
    }

    if (logErrors) {
      console.error(
        JSON.stringify({
          level: 'error',
          service: 'api',
          requestId,
          errorName: err instanceof Error ? err.name : 'UnknownError',
          message: err instanceof Error ? err.message : 'Unexpected error',
        }),
      );
    }

    const payload: ApiErrorResponse = {
      error: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred. Please try again.',
      requestId,
    };
    res.status(500).json(payload);
  };
}
