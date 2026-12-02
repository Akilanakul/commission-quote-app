import { createMockVendorApp } from './app.js';
import { loadConfig } from './config.js';

const config = loadConfig();
const app = createMockVendorApp({
  apiKey: config.apiKey,
  failureRate: config.failureRate,
  timeoutRate: config.timeoutRate,
  minLatencyMs: config.minLatencyMs,
  maxLatencyMs: config.maxLatencyMs,
  timeoutDelayMs: config.timeoutDelayMs,
});

app.listen(config.port, () => {
  console.log(
    JSON.stringify({
      level: 'info',
      service: 'mock-vendor-api',
      message: `Mock Vendor API listening on http://localhost:${config.port}`,
      failureRate: config.failureRate,
      timeoutRate: config.timeoutRate,
    }),
  );
});
