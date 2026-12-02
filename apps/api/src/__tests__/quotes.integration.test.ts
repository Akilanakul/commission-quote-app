import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../app.js';
import type { VendorQuoteClient } from '../clients/vendorQuoteClient.js';
import {
  VendorAuthError,
  VendorContractError,
  VendorTimeoutError,
  VendorUnavailableError,
} from '../errors.js';

describe('POST /api/quotes (BFF Integration Tests)', () => {
  it('short-circuits invalid inputs (including >2 decimal places) with 400 and never calls vendor', async () => {
    const generateQuote = vi.fn();
    const vendorClient: VendorQuoteClient = { generateQuote };
    const app = createApiApp({ vendorClient, logRequests: false, logErrors: false });

    // >2 decimal places (would silently round to cents if allowed)
    const threeDecimals = await request(app).post('/api/quotes').send({
      loanAmount: 1000.005,
      loanTermInMonths: 36,
      riskBand: 'LOW',
    });
    expect(threeDecimals.status).toBe(400);
    expect(threeDecimals.body.error).toBe('VALIDATION_ERROR');
    expect(threeDecimals.body.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: 'loanAmount',
          message: expect.stringContaining('2 decimal places'),
        }),
      ]),
    );

    // Below platform $1,000 minimum
    const belowMin = await request(app).post('/api/quotes').send({
      loanAmount: 500,
      loanTermInMonths: 12,
      riskBand: 'MEDIUM',
    });
    expect(belowMin.status).toBe(400);
    expect(belowMin.body.details[0].field).toBe('loanAmount');

    // Fractional loanTermInMonths
    const decimalTerm = await request(app).post('/api/quotes').send({
      loanAmount: 25_000,
      loanTermInMonths: 24.5,
      riskBand: 'HIGH',
    });
    expect(decimalTerm.status).toBe(400);
    expect(decimalTerm.body.details[0].field).toBe('loanTermInMonths');

    expect(generateQuote).not.toHaveBeenCalled();
  });

  it('always generates a fresh server-side x-request-id and ignores client-supplied values', async () => {
    const generateQuote = vi.fn().mockResolvedValue({
      quoteId: 'qt_server-1',
      commissionRate: 0.0275,
      totalCommission: 6875,
    });
    const app = createApiApp({
      vendorClient: { generateQuote },
      logRequests: false,
      logErrors: false,
    });

    const spoofedHeader = 'client-spoofed-request-id-123';
    const res = await request(app)
      .post('/api/quotes')
      .set('x-request-id', spoofedHeader)
      .send({
        loanAmount: 250_000,
        loanTermInMonths: 60,
        riskBand: 'MEDIUM',
      });

    expect(res.status).toBe(200);
    expect(res.headers['x-request-id']).toBeDefined();
    expect(res.headers['x-request-id']).not.toBe(spoofedHeader);
    expect(generateQuote).toHaveBeenCalledWith(
      { loanAmount: 250_000, loanTermInMonths: 60, riskBand: 'MEDIUM' },
      { requestId: res.headers['x-request-id'] },
    );
  });

  it('maps upstream timeout and vendor errors to 504/502 with requestId in body', async () => {
    const timeoutApp = createApiApp({
      vendorClient: {
        generateQuote: vi.fn().mockRejectedValue(new VendorTimeoutError(3000)),
      },
      logRequests: false,
      logErrors: false,
    });

    const timeoutRes = await request(timeoutApp).post('/api/quotes').send({
      loanAmount: 50_000,
      loanTermInMonths: 36,
      riskBand: 'LOW',
    });
    expect(timeoutRes.status).toBe(504);
    expect(timeoutRes.body.error).toBe('VENDOR_TIMEOUT');
    expect(timeoutRes.body.requestId).toBe(timeoutRes.headers['x-request-id']);

    const authFailApp = createApiApp({
      vendorClient: {
        generateQuote: vi.fn().mockRejectedValue(new VendorAuthError(401)),
      },
      logRequests: false,
      logErrors: false,
    });
    const authRes = await request(authFailApp).post('/api/quotes').send({
      loanAmount: 50_000,
      loanTermInMonths: 36,
      riskBand: 'LOW',
    });
    expect(authRes.status).toBe(502);
    expect(authRes.body.error).toBe('VENDOR_UNAVAILABLE');
    expect(authRes.body.message).not.toMatch(/api-key|401|unauthorized/i);

    const contractErrApp = createApiApp({
      vendorClient: {
        generateQuote: vi.fn().mockRejectedValue(new VendorContractError(400)),
      },
      logRequests: false,
      logErrors: false,
    });
    const contractRes = await request(contractErrApp).post('/api/quotes').send({
      loanAmount: 50_000,
      loanTermInMonths: 36,
      riskBand: 'LOW',
    });
    expect(contractRes.status).toBe(502);
    expect(contractRes.body.error).toBe('VENDOR_CONTRACT_ERROR');

    const unavailableApp = createApiApp({
      vendorClient: {
        generateQuote: vi.fn().mockRejectedValue(new VendorUnavailableError('503')),
      },
      logRequests: false,
      logErrors: false,
    });
    const unavailableRes = await request(unavailableApp).post('/api/quotes').send({
      loanAmount: 50_000,
      loanTermInMonths: 36,
      riskBand: 'LOW',
    });
    expect(unavailableRes.status).toBe(502);
    expect(unavailableRes.body.error).toBe('VENDOR_UNAVAILABLE');
  });
});
