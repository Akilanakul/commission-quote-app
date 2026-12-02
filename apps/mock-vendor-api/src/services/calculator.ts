import crypto from 'node:crypto';

export type VendorRiskBand = 'LOW' | 'MEDIUM' | 'HIGH';

export interface VendorQuoteInput {
  loanAmount: number;
  loanTermInMonths: number;
  riskBand: VendorRiskBand;
}

export interface VendorQuoteOutput {
  quoteId: string;
  commissionRate: number;
  totalCommission: number;
}

/**
 * Base commission rates in basis points (100 bps = 1.00%).
 */
const BASE_RATE_BPS: Record<VendorRiskBand, number> = {
  LOW: 150, // 1.50%
  MEDIUM: 250, // 2.50%
  HIGH: 400, // 4.00%
};

/**
 * Non-cumulative term adjustments in basis points:
 *   - 1 to 36 months:  +0.00% (0 bps)
 *   - 37 to 60 months: +0.25% (25 bps)
 *   - 61+ months:      +0.50% (50 bps)
 */
function getTermAdjustmentBps(loanTermInMonths: number): number {
  if (loanTermInMonths > 60) {
    return 50;
  }
  if (loanTermInMonths > 36) {
    return 25;
  }
  return 0;
}

/**
 * Calculates commission using integer cents and basis points to avoid
 * binary floating-point rounding traps (e.g. 1.005 * 100 = 100.49999999999999).
 */
export function calculateCommissionQuote(
  input: VendorQuoteInput,
  generateId: () => string = () => `qt_${crypto.randomUUID()}`,
): VendorQuoteOutput {
  const totalBps = BASE_RATE_BPS[input.riskBand] + getTermAdjustmentBps(input.loanTermInMonths);
  const commissionRate = totalBps / 10_000;

  const amountInCents = Math.round(input.loanAmount * 100);
  const totalCommissionCents = Math.round((amountInCents * totalBps) / 10_000);
  const totalCommission = totalCommissionCents / 100;

  return {
    quoteId: generateId(),
    commissionRate,
    totalCommission,
  };
}
