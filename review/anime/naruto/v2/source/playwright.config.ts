import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: ".",
  workers: 1,
  timeout: 120000,
  use: {
    launchOptions: {
      args: [
        process.platform === "darwin"
          ? "--use-angle=metal"
          : "--use-angle=swiftshader",
      ],
    },
  },
  webServer: {
    command: "pnpm dev",
    cwd: process.cwd(),
    port: 5173,
    reuseExistingServer: true,
  },
});
