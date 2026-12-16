import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  // The tests share one server-side board, so they must run one at a time.
  workers: 1,
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  use: {
    baseURL: "http://127.0.0.1:8001",
    trace: "retain-on-failure",
  },
  // A separate Compose project with its own volume, so tests never touch the
  // board in the app on port 8000.
  webServer: {
    command: "docker compose -p pm-test up --build",
    cwd: "..",
    env: { APP_PORT: "8001" },
    url: "http://127.0.0.1:8001/api/health",
    timeout: 300_000,
    gracefulShutdown: { signal: "SIGINT", timeout: 60_000 },
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], channel: "chrome" },
    },
  ],
});
