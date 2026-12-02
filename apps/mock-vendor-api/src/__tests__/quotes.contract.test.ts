import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createMockVendorApp } from '../app.js';

const TEST_API_KEY = 'super-secret-vendor-key';

function createTestApp(overrides?: { failureRate?: number; timeoutRate?: number }) {
  return createMockVendorApp({
    apiKey: TEST_API_KEY,
    failureRate: overrides?.failureRate ?? 0,
    timeoutRate: overrides?.timeoutRate ?? 0,
    minLatencyMs: 0,
    maxLatencyMs: 0,
    timeoutDelayMs: 0,
    logRequests: false,
    // Provider contract enforcement: asserts EVERY response (200, 400, 401, 503)
    // matches contracts/vendor-commission-api.openapi.yaml
    validateResponses: true,
    random: () => 0.5,
    sleep: async () => {},
  });
}

describe('Mock Vendor API (Provider Contract Tests)', () => {
  it('returns a spec-valid 200 health response without requiring api-key', async () => {
    const app = createTestApp();
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', service: 'mock-vendor-api' });
  });

  it('rejects requests missing the api-key header with 401', async () => {
    const app = createTestApp();
    const res = await request(app).post('/quotes').send({
      loanAmount: 100_000,
      loanTermInMonths: 36,
      riskBand: 'LOW',
    });

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('UNAUTHORIZED');
  });

  it('rejects requests with an invalid api-key header with 401', async () => {
    const app = createTestApp();
    const res = await request(app)
      .post('/quotes')
      .set('api-key', 'wrong-key')
      .send({
        loanAmount: 100_000,
        loanTermInMonths: 36,
        riskBand: 'LOW',
      });

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('UNAUTHORIZED');
  });

  it('validates payloads against the OpenAPI spec and returns 400 for invalid inputs', async () => {
    const app = createTestApp();

    const zeroAmount = await request(app)
      .post('/quotes')
      .set('api-key', TEST_API_KEY)
      .send({ loanAmount: 0, loanTermInMonths: 36, riskBand: 'LOW' });
    expect(zeroAmount.status).toBe(400);
    expect(zeroAmount.body.error).toBe('VALIDATION_ERROR');

    const decimalTerm = await request(app)
      .post('/quotes')
      .set('api-key', TEST_API_KEY)
      .send({ loanAmount: 50_000, loanTermInMonths: 12.5, riskBand: 'MEDIUM' });
    expect(decimalTerm.status).toBe(400);

    const invalidRiskBand = await request(app)
      .post('/quotes')
      .set('api-key', TEST_API_KEY)
      .send({ loanAmount: 50_000, loanTermInMonths: 12, riskBand: 'EXTREME' });
    expect(invalidRiskBand.status).toBe(400);
  });

  it('returns a spec-valid 200 commission quote for a valid authenticated request', async () => {
    const app = createTestApp();
    const res = await request(app)
      .post('/quotes')
      .set('api-key', TEST_API_KEY)
      .send({
        loanAmount: 250_000,
        loanTermInMonths: 60,
        riskBand: 'MEDIUM',
      });

    expect(res.status).toBe(200);
    expect(res.body.quoteId).toMatch(/^qt_/);
    expect(res.body.commissionRate).toBe(0.0275);
    expect(res.body.totalCommission).toBe(6875);
  });

  it('deterministically returns a spec-valid 503 when failureRate is 1', async () => {
    const app = createTestApp({ failureRate: 1 });
    const res = await request(app)
      .post('/quotes')
      .set('api-key', TEST_API_KEY)
      .send({
        loanAmount: 100_000,
        loanTermInMonths: 24,
        riskBand: 'HIGH',
      });

    expect(res.status).toBe(503);
    expect(res.body.error).toBe('SERVICE_UNAVAILABLE');
  });
});
