import type { LendingQuoteRequest, QuoteResponse } from '@commission-quote/shared';
import {
  vendorQuoteResponseSchema,
  type VendorQuoteRequest,
} from '@commission-quote/vendor-contract';
import {
  VendorAuthError,
  VendorContractError,
  VendorInvalidResponseError,
  VendorTimeoutError,
  VendorUnavailableError,
} from '../errors.js';

export interface QuoteRequestContext {
  requestId?: string;
}

/**
 * Port / Adapter interface decoupling our Lending Platform from the
 * external vendor's transport, wire format, or implementation language.
 */
export interface VendorQuoteClient {
  generateQuote(
    input: LendingQuoteRequest,
    context?: QuoteRequestContext,
  ): Promise<QuoteResponse>;
}

export interface HttpVendorQuoteClientOptions {
  baseUrl: string;
  apiKey: string;
  timeoutMs: number;
  fetchImpl?: typeof fetch;
}

/**
 * Anti-Corruption Layer for the third-party Commission Quote API.
 * Translates between internal Lending Platform types (@commission-quote/shared)
 * and OpenAPI-generated vendor wire types (@commission-quote/vendor-contract),
 * while owning api-key auth, timeouts, and defensive error mapping.
 */
export class HttpVendorQuoteClient implements VendorQuoteClient {
  private readonly endpointUrl: string;
  private readonly apiKey: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: HttpVendorQuoteClientOptions) {
    this.endpointUrl = `${options.baseUrl.replace(/\/+$/, '')}/quotes`;
    this.apiKey = options.apiKey;
    this.timeoutMs = options.timeoutMs;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async generateQuote(
    input: LendingQuoteRequest,
    context?: QuoteRequestContext,
  ): Promise<QuoteResponse> {
    const controller = new AbortController();
    const timeoutHandle = setTimeout(() => controller.abort(), this.timeoutMs);

    const headers: Record<string, string> = {
      'content-type': 'application/json',
      accept: 'application/json',
      'api-key': this.apiKey,
    };

    if (context?.requestId) {
      headers['x-request-id'] = context.requestId;
    }

    // Explicit internal -> generated vendor wire DTO mapping
    const wireRequest: VendorQuoteRequest = {
      loanAmount: input.loanAmount,
      loanTermInMonths: input.loanTermInMonths,
      riskBand: input.riskBand,
    };

    let response: Response;
    try {
      response = await this.fetchImpl(this.endpointUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(wireRequest),
        signal: controller.signal,
      });
    } catch (error) {
      if (isAbortError(error)) {
        throw new VendorTimeoutError(this.timeoutMs, error);
      }
      throw new VendorUnavailableError(
        `Network error communicating with vendor API at ${this.endpointUrl}`,
        error,
      );
    } finally {
      clearTimeout(timeoutHandle);
    }

    if (response.status === 401 || response.status === 403) {
      throw new VendorAuthError(response.status);
    }

    if (response.status === 400 || response.status === 422) {
      const detail = await readErrorSummary(response);
      throw new VendorContractError(response.status, detail);
    }

    if (response.status === 429 || response.status >= 500) {
      throw new VendorUnavailableError(`Vendor API returned HTTP ${response.status}`);
    }

    if (!response.ok) {
      throw new VendorUnavailableError(`Vendor API returned unexpected HTTP ${response.status}`);
    }

    let rawBody: unknown;
    try {
      rawBody = await response.json();
    } catch (error) {
      throw new VendorInvalidResponseError(
        'Vendor API returned a non-JSON body with HTTP 200',
        error,
      );
    }

    // Validate untrusted external response against the OpenAPI-generated Zod schema
    const parsed = vendorQuoteResponseSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new VendorInvalidResponseError(
        `Vendor API response failed contract validation: ${parsed.error.issues
          .map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`)
          .join('; ')}`,
      );
    }

    // Explicit generated vendor wire DTO -> internal domain model mapping
    return {
      quoteId: parsed.data.quoteId,
      commissionRate: parsed.data.commissionRate,
      totalCommission: parsed.data.totalCommission,
    };
  }
}

function isAbortError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === 'AbortError' || error.name === 'TimeoutError')
  );
}

async function readErrorSummary(response: Response): Promise<string | undefined> {
  try {
    const text = (await response.text()).trim();
    return text ? text.slice(0, 200) : undefined;
  } catch {
    return undefined;
  }
}
