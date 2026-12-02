import type { ApiErrorCode, FieldError } from '@commission-quote/shared';

export class AppError extends Error {
  readonly statusCode: number;
  readonly code: ApiErrorCode;
  readonly publicMessage: string;
  readonly details?: FieldError[];

  constructor(options: {
    statusCode: number;
    code: ApiErrorCode;
    publicMessage: string;
    internalMessage?: string;
    details?: FieldError[];
    cause?: unknown;
  }) {
    super(options.internalMessage ?? options.publicMessage, { cause: options.cause });
    this.name = new.target.name;
    this.statusCode = options.statusCode;
    this.code = options.code;
    this.publicMessage = options.publicMessage;
    this.details = options.details;
  }
}

export class ValidationError extends AppError {
  constructor(details: FieldError[], message = 'Please check the loan details and try again.') {
    super({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      publicMessage: message,
      details,
    });
  }
}

export class VendorTimeoutError extends AppError {
  constructor(timeoutMs: number, cause?: unknown) {
    super({
      statusCode: 504,
      code: 'VENDOR_TIMEOUT',
      publicMessage: 'The quote request timed out. Please try again.',
      internalMessage: `Vendor API request timed out after ${timeoutMs}ms`,
      cause,
    });
  }
}

export class VendorUnavailableError extends AppError {
  constructor(internalMessage: string, cause?: unknown) {
    super({
      statusCode: 502,
      code: 'VENDOR_UNAVAILABLE',
      publicMessage: 'The commission quote service is temporarily unavailable. Please try again.',
      internalMessage,
      cause,
    });
  }
}

/**
 * Vendor rejected our server-side credentials (401/403).
 * Mapped to 502 (upstream dependency failed) with a generic message so we
 * never forward a misleading 401 to the browser or leak API key state.
 */
export class VendorAuthError extends AppError {
  constructor(statusCode: number) {
    super({
      statusCode: 502,
      code: 'VENDOR_UNAVAILABLE',
      publicMessage: 'Unable to process your quote right now. Please contact support.',
      internalMessage: `Vendor API rejected server credentials with HTTP ${statusCode}. Verify VENDOR_API_KEY.`,
    });
  }
}

/**
 * Vendor returned 400/422 for a payload that already passed our BFF validation,
 * indicating contract drift between our BFF and the external vendor.
 */
export class VendorContractError extends AppError {
  constructor(statusCode: number, detail?: string) {
    super({
      statusCode: 502,
      code: 'VENDOR_CONTRACT_ERROR',
      publicMessage: 'Unable to process your quote right now. Please contact support.',
      internalMessage: `Vendor API rejected a BFF-validated request with HTTP ${statusCode}${detail ? `: ${detail}` : ''}`,
    });
  }
}

export class VendorInvalidResponseError extends AppError {
  constructor(internalMessage: string, cause?: unknown) {
    super({
      statusCode: 502,
      code: 'VENDOR_INVALID_RESPONSE',
      publicMessage: 'Received an unexpected response from the quote service. Please try again.',
      internalMessage,
      cause,
    });
  }
}
