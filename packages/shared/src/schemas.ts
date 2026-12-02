import { z } from 'zod';

/**
 * Lending Platform internal validation schemas (web <-> BFF boundary).
 *
 * Product policy limits ($1,000-$10,000,000, 1-360 months, max 2 decimal places)
 * belong to our Lending Platform rather than the third-party vendor contract.
 */
export const RISK_BANDS = ['LOW', 'MEDIUM', 'HIGH'] as const;

export const PLATFORM_LOAN_LIMITS = {
  MIN_AMOUNT: 1_000,
  MAX_AMOUNT: 10_000_000,
  MIN_TERM_MONTHS: 1,
  MAX_TERM_MONTHS: 360,
} as const;

export const riskBandSchema = z.enum(RISK_BANDS, {
  errorMap: () => ({ message: 'Risk band must be LOW, MEDIUM, or HIGH.' }),
});

function hasAtMostTwoDecimals(value: number): boolean {
  return Number(value.toFixed(2)) === value;
}

export const lendingQuoteRequestSchema = z.object({
  loanAmount: z
    .number({
      required_error: 'Loan amount is required.',
      invalid_type_error: 'Loan amount must be a valid number.',
    })
    .finite('Loan amount must be a finite number.')
    .min(
      PLATFORM_LOAN_LIMITS.MIN_AMOUNT,
      `Loan amount must be at least $${PLATFORM_LOAN_LIMITS.MIN_AMOUNT.toLocaleString('en-US')}.`,
    )
    .max(
      PLATFORM_LOAN_LIMITS.MAX_AMOUNT,
      `Loan amount cannot exceed $${PLATFORM_LOAN_LIMITS.MAX_AMOUNT.toLocaleString('en-US')}.`,
    )
    .refine(
      hasAtMostTwoDecimals,
      'Loan amount can have at most 2 decimal places.',
    ),
  loanTermInMonths: z
    .number({
      required_error: 'Loan term is required.',
      invalid_type_error: 'Loan term must be a valid number.',
    })
    .finite('Loan term must be a finite number.')
    .int('Loan term must be a whole number of months.')
    .min(
      PLATFORM_LOAN_LIMITS.MIN_TERM_MONTHS,
      `Loan term must be at least ${PLATFORM_LOAN_LIMITS.MIN_TERM_MONTHS} month.`,
    )
    .max(
      PLATFORM_LOAN_LIMITS.MAX_TERM_MONTHS,
      `Loan term cannot exceed ${PLATFORM_LOAN_LIMITS.MAX_TERM_MONTHS} months.`,
    ),
  riskBand: riskBandSchema,
});

export const quoteResponseSchema = z.object({
  quoteId: z.string().min(1),
  commissionRate: z.number().finite().min(0).max(1),
  totalCommission: z.number().finite().min(0),
});

export const fieldErrorSchema = z.object({
  field: z.string(),
  message: z.string(),
});

export const apiErrorCodeSchema = z.enum([
  'VALIDATION_ERROR',
  'VENDOR_UNAVAILABLE',
  'VENDOR_TIMEOUT',
  'VENDOR_CONTRACT_ERROR',
  'VENDOR_INVALID_RESPONSE',
  'INTERNAL_ERROR',
  'NOT_FOUND',
]);

export const apiErrorResponseSchema = z.object({
  error: apiErrorCodeSchema,
  message: z.string(),
  requestId: z.string().optional(),
  details: z.array(fieldErrorSchema).optional(),
});

export type RiskBand = z.infer<typeof riskBandSchema>;
export type LendingQuoteRequest = z.infer<typeof lendingQuoteRequestSchema>;
export type QuoteResponse = z.infer<typeof quoteResponseSchema>;
export type FieldError = z.infer<typeof fieldErrorSchema>;
export type ApiErrorCode = z.infer<typeof apiErrorCodeSchema>;
export type ApiErrorResponse = z.infer<typeof apiErrorResponseSchema>;
