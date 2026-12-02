import { describe, expect, it } from 'vitest';
import { calculateCommissionQuote } from '../services/calculator.js';

describe('calculateCommissionQuote', () => {
  const fixedId = () => 'qt_test-123';

  it('calculates base rates accurately across LOW, MEDIUM, and HIGH risk bands (<= 36 months)', () => {
    expect(
      calculateCommissionQuote(
        { loanAmount: 100_000, loanTermInMonths: 36, riskBand: 'LOW' },
        fixedId,
      ),
    ).toEqual({
      quoteId: 'qt_test-123',
      commissionRate: 0.015,
      totalCommission: 1500,
    });

    expect(
      calculateCommissionQuote(
        { loanAmount: 100_000, loanTermInMonths: 36, riskBand: 'MEDIUM' },
        fixedId,
      ),
    ).toEqual({
      quoteId: 'qt_test-123',
      commissionRate: 0.025,
      totalCommission: 2500,
    });

    expect(
      calculateCommissionQuote(
        { loanAmount: 100_000, loanTermInMonths: 36, riskBand: 'HIGH' },
        fixedId,
      ),
    ).toEqual({
      quoteId: 'qt_test-123',
      commissionRate: 0.04,
      totalCommission: 4000,
    });
  });

  it('applies non-cumulative term brackets at 37-60 (+0.25%) and 61+ (+0.50%) months', () => {
    // 37 months -> +25 bps (2.50% + 0.25% = 2.75%)
    const midTerm = calculateCommissionQuote(
      { loanAmount: 250_000, loanTermInMonths: 37, riskBand: 'MEDIUM' },
      fixedId,
    );
    expect(midTerm.commissionRate).toBe(0.0275);
    expect(midTerm.totalCommission).toBe(6875);

    // 60 months -> still +25 bps
    const sixtyMonths = calculateCommissionQuote(
      { loanAmount: 250_000, loanTermInMonths: 60, riskBand: 'MEDIUM' },
      fixedId,
    );
    expect(sixtyMonths.commissionRate).toBe(0.0275);

    // 61 months -> +50 bps non-cumulative (2.50% + 0.50% = 3.00%, NOT 3.25%)
    const sixtyOneMonths = calculateCommissionQuote(
      { loanAmount: 250_000, loanTermInMonths: 61, riskBand: 'MEDIUM' },
      fixedId,
    );
    expect(sixtyOneMonths.commissionRate).toBe(0.03);
    expect(sixtyOneMonths.totalCommission).toBe(7500);

    // 72 months HIGH -> 4.00% + 0.50% = 4.50%
    const seventyTwoMonths = calculateCommissionQuote(
      { loanAmount: 200_000, loanTermInMonths: 72, riskBand: 'HIGH' },
      fixedId,
    );
    expect(seventyTwoMonths.commissionRate).toBe(0.045);
    expect(seventyTwoMonths.totalCommission).toBe(9000);
  });

  it('handles decimal amounts cleanly using integer cents and basis points', () => {
    const result = calculateCommissionQuote(
      { loanAmount: 1000.5, loanTermInMonths: 12, riskBand: 'LOW' },
      fixedId,
    );
    // 1000.50 * 0.015 = 15.0075 -> 15.01
    expect(result.commissionRate).toBe(0.015);
    expect(result.totalCommission).toBe(15.01);
  });
});
