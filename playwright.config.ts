import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";

export default defineConfig({
  testDir: "./tests",
  testMatch: "*.e2e.ts",
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:4175",
    browserName: "chromium",
    launchOptions: process.env.CHROMIUM_PATH
      ? { executablePath: process.env.CHROMIUM_PATH }
      : {},
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run start",
    cwd: resolve("."),
    url: "http://127.0.0.1:4175/api/health",
    env: {
      PORT: "4175",
      DB_PATH: join(tmpdir(), `oddments-e2e-${randomUUID()}.sqlite`),
    },
    reuseExistingServer: false,
  },
});
