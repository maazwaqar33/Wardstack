import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  workers: 1,
  timeout: 25000,
  use: {
    baseURL: "http://127.0.0.1:4179",
    channel: process.env.CI ? undefined : "chrome",
    reducedMotion: "reduce",
  },
  webServer: {
    command: "npm run preview -- --port 4179 --strictPort",
    url: "http://127.0.0.1:4179",
    reuseExistingServer: false,
  },
});
