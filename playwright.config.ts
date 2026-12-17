import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 90_000,
  use: {
    headless: true,
    launchOptions: {
      args: [
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-webgl',
        '--ignore-gpu-blocklist',
      ],
    },
  },
  webServer: [
    {
      command: 'pnpm --filter @character-studio/creator preview --strictPort --port '+(process.env.CREATOR_TEST_PORT ?? 4173),
      port: Number(process.env.CREATOR_TEST_PORT ?? 4173),
      reuseExistingServer: !process.env.CREATOR_TEST_PORT,
      timeout: 30_000,
    },
    {
      command: 'pnpm --filter @character-studio/playground preview --strictPort --port '+(process.env.PLAYGROUND_TEST_PORT ?? 4174),
      port: Number(process.env.PLAYGROUND_TEST_PORT ?? 4174),
      reuseExistingServer: !process.env.PLAYGROUND_TEST_PORT,
      timeout: 30_000,
    },
  ],
});
