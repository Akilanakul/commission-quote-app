import type { z } from 'zod';
import {
  createCommissionQuoteBody,
  createCommissionQuoteHeader,
  createCommissionQuoteResponse,
  getVendorHealthResponse,
} from './generated/vendorApi.zod.js';

/**
 * Public entrypoint for the OpenAPI-generated third-party vendor contract.
 * Re-exports generated Zod schemas and inferred TypeScript types so the BFF
 * Anti-Corruption Layer has a single, drift-checked wire contract.
 */
export const vendorHealthResponseSchema = getVendorHealthResponse;
export const vendorQuoteHeadersSchema = createCommissionQuoteHeader;
export const vendorQuoteRequestSchema = createCommissionQuoteBody;
export const vendorQuoteResponseSchema = createCommissionQuoteResponse;

export type VendorHealthResponse = z.infer<typeof vendorHealthResponseSchema>;
export type VendorQuoteRequest = z.infer<typeof vendorQuoteRequestSchema>;
export type VendorQuoteResponse = z.infer<typeof vendorQuoteResponseSchema>;
export type VendorRiskBand = VendorQuoteRequest['riskBand'];
