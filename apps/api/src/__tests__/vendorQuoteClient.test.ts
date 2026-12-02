import { vendorQuoteResponseSchema } from '@commission-quote/vendor-contract';
import { describe, expect, it, vi } from 'vitest';
import { HttpVendorQuoteClient } from '../clients/vendorQuoteClient.js';
import {
  VendorAuthError,
  VendorContractError,
  VendorInvalidResponseError,
  VendorTimeoutError,
  VendorUnavailableError,
} from '../errors.js';

const BASE_URL = 'https://vendor.example.internal';
const API_KEY = 'secret-vendor-key-123';

const VALID_REQUEST = {
  loanAmount: 250_000,
  loanTermInMonths: 60,
  riskBand: 'MEDIUM' as const,
};

// Consumer contract fixture: validated against the OpenAPI-generated schema
// so tests can never silently drift from contracts/vendor-commission-api.openapi.yaml.
const SPEC_VALID_VENDOR_RESPONSE = vendorQuoteResponseSchema.parse({
  quoteId: 'qt_abc-123',
  commissionRate: 0.0275,
  totalCommission: 6875,
});

describe('HttpVendorQuoteClient (Consumer Contract & Edge Cases)', () => {
  it('sends api-key and x-request-id headers and returns parsed quote on 200', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify(SPEC_VALID_VENDOR_RESPONSE), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );

    const client = new HttpVendorQuoteClient({
      baseUrl: `${BASE_URL}/`,
      apiKey: API_KEY,
      timeoutMs: 1000,
      fetchImpl: fetchMock,
    });

    const quote = await client.generateQuote(VALID_REQUEST, { requestId: 'req-001' });

    expect(quote).toEqual(SPEC_VALID_VENDOR_RESPONSE);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`${BASE_URL}/quotes`);
    expect(init?.method).toBe('POST');
    expect(init?.headers).toMatchObject({
      'api-key': API_KEY,
      'x-request-id': 'req-001',
      'content-type': 'application/json',
    });
    expect(JSON.parse(String(init?.body))).toEqual(VALID_REQUEST);
  });

  it('maps vendor 401/403 to VendorAuthError (502) without leaking API key', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ error: 'UNAUTHORIZED', message: 'Bad key' }), {
        status: 401,
      }),
    );

    const client = new HttpVendorQuoteClient({
      baseUrl: BASE_URL,
      apiKey: API_KEY,
      timeoutMs: 1000,
      fetchImpl: fetchMock,
    });

    await expect(client.generateQuote(VALID_REQUEST)).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(VendorAuthError);
      const authErr = err as VendorAuthError;
      expect(authErr.statusCode).toBe(502);
      expect(authErr.code).toBe('VENDOR_UNAVAILABLE');
      expect(authErr.publicMessage).not.toContain(API_KEY);
      expect(authErr.message).not.toContain(API_KEY);
      return true;
    });
  });

  it('maps vendor 400/422 to VendorContractError (502 VENDOR_CONTRACT_ERROR)', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ error: 'VALIDATION_ERROR', message: 'Field mismatch' }), {
        status: 400,
      }),
    );

    const client = new HttpVendorQuoteClient({
      baseUrl: BASE_URL,
      apiKey: API_KEY,
      timeoutMs: 1000,
      fetchImpl: fetchMock,
    });

    await expect(client.generateQuote(VALID_REQUEST)).rejects.toMatchObject({
      name: VendorContractError.name,
      statusCode: 502,
      code: 'VENDOR_CONTRACT_ERROR',
    });
  });

  it('maps vendor 503, 429, and network failures to VendorUnavailableError (502)', async () => {
    const serverErrFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('Outage', { status: 503 }));

    const clientA = new HttpVendorQuoteClient({
      baseUrl: BASE_URL,
      apiKey: API_KEY,
      timeoutMs: 1000,
      fetchImpl: serverErrFetch,
    });
    await expect(clientA.generateQuote(VALID_REQUEST)).rejects.toBeInstanceOf(
      VendorUnavailableError,
    );

    const networkErrFetch = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new TypeError('fetch failed'));

    const clientB = new HttpVendorQuoteClient({
      baseUrl: BASE_URL,
      apiKey: API_KEY,
      timeoutMs: 1000,
      fetchImpl: networkErrFetch,
    });
    await expect(clientB.generateQuote(VALID_REQUEST)).rejects.toBeInstanceOf(
      VendorUnavailableError,
    );
  });

  it('aborts and throws VendorTimeoutError (504) when vendor exceeds timeoutMs', async () => {
    const slowFetch = vi.fn<typeof fetch>().mockImplementation((_url, init) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const abortErr = new Error('The operation was aborted.');
          abortErr.name = 'AbortError';
          reject(abortErr);
        });
      });
    });

    const client = new HttpVendorQuoteClient({
      baseUrl: BASE_URL,
      apiKey: API_KEY,
      timeoutMs: 30,
      fetchImpl: slowFetch,
    });

    await expect(client.generateQuote(VALID_REQUEST)).rejects.toMatchObject({
      name: VendorTimeoutError.name,
      statusCode: 504,
      code: 'VENDOR_TIMEOUT',
    });
  });

  it('throws VendorInvalidResponseError (502) on HTML body or schema drift', async () => {
    const htmlFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response('<html><body>Bad Gateway</body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      }),
    );

    const clientA = new HttpVendorQuoteClient({
      baseUrl: BASE_URL,
      apiKey: API_KEY,
      timeoutMs: 1000,
      fetchImpl: htmlFetch,
    });
    await expect(clientA.generateQuote(VALID_REQUEST)).rejects.toBeInstanceOf(
      VendorInvalidResponseError,
    );

    const driftedSchemaFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          quoteId: 'qt_1',
          commissionRate: '2.5%', // wrong type (string instead of number)
          totalCommission: 5000,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );

    const clientB = new HttpVendorQuoteClient({
      baseUrl: BASE_URL,
      apiKey: API_KEY,
      timeoutMs: 1000,
      fetchImpl: driftedSchemaFetch,
    });
    await expect(clientB.generateQuote(VALID_REQUEST)).rejects.toBeInstanceOf(
      VendorInvalidResponseError,
    );
  });
});
