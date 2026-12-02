import { defineConfig } from 'orval';

export default defineConfig({
  vendorApiZod: {
    input: {
      target: '../../contracts/vendor-commission-api.openapi.yaml',
    },
    output: {
      client: 'zod',
      mode: 'single',
      target: './src/generated/vendorApi.zod.ts',
      clean: true,
    },
  },
});
