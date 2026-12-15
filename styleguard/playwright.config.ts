import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  timeout: 150000,
  expect: { timeout: 60000 },
  use: { baseURL: 'http://127.0.0.1:4180', launchOptions: { args: ['--enable-unsafe-swiftshader'] } },
  webServer: {
    command: 'npm exec -- vite preview --host 127.0.0.1 --port 4180 --strictPort',
    port: 4180,
  },
})
