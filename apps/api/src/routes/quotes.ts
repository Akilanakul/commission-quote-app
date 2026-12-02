import { lendingQuoteRequestSchema } from '@commission-quote/shared';
import { Router } from 'express';
import type { VendorQuoteClient } from '../clients/vendorQuoteClient.js';
import { ValidationError } from '../errors.js';

export function createQuotesRouter(vendorClient: VendorQuoteClient): Router {
  const router = Router();

  router.post('/', (req, res, next) => {
    void (async () => {
      const parsed = lendingQuoteRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        const details = parsed.error.issues.map((issue) => ({
          field: issue.path.join('.') || 'body',
          message: issue.message,
        }));
        throw new ValidationError(details);
      }

      const quote = await vendorClient.generateQuote(parsed.data, {
        requestId: res.locals.requestId,
      });

      res.status(200).json(quote);
    })().catch(next);
  });

  return router;
}
