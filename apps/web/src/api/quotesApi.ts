import {
  apiErrorResponseSchema,
  quoteResponseSchema,
  type ApiErrorCode,
  type FieldError,
  type LendingQuoteRequest,
  type QuoteResponse,
} from '@commission-quote/shared';

export class QuoteApiError extends Error {
  readonly code: ApiErrorCode | 'NETWORK_ERROR';
  readonly requestId?: string;
  readonly details?: FieldError[];

  constructor(options: {
    message: string;
    code: ApiErrorCode | 'NETWORK_ERROR';
    requestId?: string;
    details?: FieldError[];
  }) {
    super(options.message);
    this.name = 'QuoteApiError';
    this.code = options.code;
    this.requestId = options.requestId;
    this.details = options.details;
  }
}

export async function requestCommissionQuote(
  payload: LendingQuoteRequest,
  signal?: AbortSignal,
): Promise<QuoteResponse> {
  let response: Response;

  try {
    response = await fetch('/api/quotes', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal,
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw error;
    }
    throw new QuoteApiError({
      code: 'NETWORK_ERROR',
      message: 'Unable to reach the server. Please check your connection and try again.',
    });
  }

  const headerRequestId = response.headers.get('x-request-id') ?? undefined;
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    const parsedError = apiErrorResponseSchema.safeParse(body);
    if (parsedError.success) {
      throw new QuoteApiError({
        code: parsedError.data.error,
        message: parsedError.data.message,
        requestId: parsedError.data.requestId ?? headerRequestId,
        details: parsedError.data.details,
      });
    }

    throw new QuoteApiError({
      code: 'INTERNAL_ERROR',
      message: 'Something went wrong while generating the quote. Please try again.',
      requestId: headerRequestId,
    });
  }

  const parsedQuote = quoteResponseSchema.safeParse(body);
  if (!parsedQuote.success) {
    throw new QuoteApiError({
      code: 'VENDOR_INVALID_RESPONSE',
      message: 'Received an unexpected response from the server. Please try again.',
      requestId: headerRequestId,
    });
  }

  return parsedQuote.data;
}
