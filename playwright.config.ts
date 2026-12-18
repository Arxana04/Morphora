import { defineConfig } from '@playwright/test';

const devPort = process.env.CI ? 4175 : 5173;

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 90_000,
  // WebGL runs on SwiftShader (CPU), so many parallel studio tabs starve each
  // other and time out; a few workers keep the suite fast and deterministic.
  workers: 2,
  retries: 1,
  expect: { timeout: 10_000 },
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
  // The AI-bridge spec sends commands to whichever studio tab is connected to the
  // preview server, so it runs on its own after every other spec has finished.
  projects: [
    { name: 'app', testIgnore: /agent-and-image-to-3d\.spec\.ts/ },
    { name: 'agent-bridge', testMatch: /agent-and-image-to-3d\.spec\.ts/, dependencies: ['app'] },
  ],
  webServer: [
    {
      command: `pnpm --filter @character-studio/creator exec vite --port ${devPort} --strictPort`,
      port: devPort,
      reuseExistingServer: !process.env.CI,
      timeout: 60000,
    },
    {
      command: 'pnpm --filter @character-studio/creator preview --strictPort --port ' + (process.env.CREATOR_TEST_PORT ?? 4173),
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
