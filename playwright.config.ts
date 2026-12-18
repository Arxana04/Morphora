import { defineConfig } from '@playwright/test';

const devPort = process.env.CI ? 4175 : 5173;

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
      command: `pnpm --filter @character-studio/creator exec vite --port ${devPort} --strictPort`,
      port: devPort,
      reuseExistingServer: !process.env.CI,
      timeout: 60000,
    },
    {
      command: 'pnpm --filter @character-studio/creator preview --port 4173',
      port: 4173,
      reuseExistingServer: true,
      timeout: 30_000,
    },
    {
      command: 'pnpm --filter @character-studio/playground preview --port 4174',
      port: 4174,
      reuseExistingServer: true,
      timeout: 30_000,
    },
  ],
});
