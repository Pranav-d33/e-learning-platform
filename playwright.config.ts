import { defineConfig, devices } from "@playwright/test";

const PORT = 3210;

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  fullyParallel: false,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Uses the locally installed Chrome; run `npx playwright install chromium` and drop this line to use bundled Chromium.
    channel: "chrome",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], channel: "chrome", storageState: "test-results/teacher.json" },
      testIgnore: /mobile\.spec\.ts/,
      dependencies: ["setup"],
    },
    {
      name: "mobile",
      use: { ...devices["Pixel 7"], channel: "chrome", storageState: "test-results/teacher.json" },
      testMatch: /mobile\.spec\.ts/,
      dependencies: ["setup"],
    },
  ],
  webServer: {
    // Production build: realistic and avoids dev-mode on-demand compilation delays.
    command: `node -e "require('fs').rmSync('.data-e2e',{recursive:true,force:true})" && npx next build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/api/status`,
    reuseExistingServer: false,
    timeout: 240_000,
    // Deterministic demo mode + throwaway storage, regardless of the developer's .env.local
    env: {
      DEMO_MODE: "true",
      DATA_DIR: ".data-e2e",
      NEXT_TELEMETRY_DISABLED: "1",
      // Auth and Firestore emulators, started by `npm run test:e2e`
      FIREBASE_PROJECT_ID: "demo-alp",
      FIRESTORE_EMULATOR_HOST: "127.0.0.1:8089",
      FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
      NEXT_PUBLIC_FIREBASE_API_KEY: "demo",
      NEXT_PUBLIC_FIREBASE_PROJECT_ID: "demo-alp",
      NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
      TEACHER_EMAILS: "teacher@school.test",
    },
  },
});
