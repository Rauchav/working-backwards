import { defineConfig } from "@playwright/test";

try { process.loadEnvFile(".env.local"); } catch {}

// E2E runs against the real Supabase project in .env.local, on a test idea that is deleted afterwards.
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 180_000,
  expect: { timeout: 15_000 },
  workers: 1,
  reporter: "list",
  use: { baseURL: "http://localhost:3123", channel: "chrome", headless: true, trace: "retain-on-failure" },
  webServer: { command: "npx next start -p 3123", url: "http://localhost:3123/login", reuseExistingServer: true, timeout: 120_000 },
});
