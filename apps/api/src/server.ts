import { createApiApp } from './app.js';
import { HttpVendorQuoteClient } from './clients/vendorQuoteClient.js';
import { loadConfig } from './config.js';

const config = loadConfig();

const vendorClient = new HttpVendorQuoteClient({
  baseUrl: config.vendorApiUrl,
  apiKey: config.vendorApiKey,
  timeoutMs: config.vendorTimeoutMs,
});

const app = createApiApp({
  vendorClient,
  corsOrigins: config.corsOrigins,
});

app.listen(config.port, () => {
  console.log(
    JSON.stringify({
      level: 'info',
      service: 'api',
      message: `Lending Platform BFF listening on http://localhost:${config.port}`,
      vendorApiUrl: config.vendorApiUrl,
      vendorTimeoutMs: config.vendorTimeoutMs,
    }),
  );
});
