import { Router } from 'express';
import { calculateCommissionQuote, type VendorQuoteInput } from '../services/calculator.js';

export interface FaultSimulationOptions {
  failureRate: number;
  timeoutRate: number;
  minLatencyMs: number;
  maxLatencyMs: number;
  timeoutDelayMs: number;
  random?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

export function createQuotesRouter(simulation: FaultSimulationOptions): Router {
  const router = Router();
  const random = simulation.random ?? Math.random;
  const sleep = simulation.sleep ?? defaultSleep;

  router.post('/', (req, res, next) => {
    void (async () => {
      // Request body has already been validated against contracts/vendor-commission-api.openapi.yaml
      const input = req.body as VendorQuoteInput;

      // Simulate realistic network/processing latency
      const latencyRange = Math.max(0, simulation.maxLatencyMs - simulation.minLatencyMs);
      const delayMs = simulation.minLatencyMs + Math.floor(random() * (latencyRange + 1));
      if (delayMs > 0) {
        await sleep(delayMs);
      }

      // Simulate real-world intermittent vendor outages & timeouts
      const faultRoll = random();
      if (faultRoll < simulation.failureRate) {
        res.status(503).json({
          error: 'SERVICE_UNAVAILABLE',
          message: 'Simulated third-party vendor outage. Please retry shortly.',
        });
        return;
      }

      if (faultRoll < simulation.failureRate + simulation.timeoutRate) {
        await sleep(simulation.timeoutDelayMs);
        if (res.writableEnded) {
          return;
        }
      }

      const quote = calculateCommissionQuote(input);
      res.status(200).json(quote);
    })().catch(next);
  });

  return router;
}
