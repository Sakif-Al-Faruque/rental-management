// Playwright settings for the Rent Management end-to-end tests.
//
// The tests start their own copy of the app on http://localhost:5099 with the in-memory demo store,
// so they never touch the real MySQL data, and every run starts empty.
//
//   npm test                 headed: you watch the browser, with a 3 second pause after each test
//   npm run test:headless    the same tests without a window and without the pause
//   npm run report           opens the HTML report of the last run
import { defineConfig } from '@playwright/test';
import { BASE_URL, PORT } from './support/env.js';


export default defineConfig({
  testDir: './tests',
  outputDir: './test-results',
  fullyParallel: false,
  workers: 1, // the tests share one app and its data, so they run one after another, in file order
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  // list: progress in the terminal; html: the report (npm run report); excel-report: results/Rent-Management-Test-Results.xlsx
  reporter: [['list'], ['html', { outputFolder: 'report', open: 'never' }], ['./support/excel-report.js']],
  use: {
    baseURL: BASE_URL,
    channel: 'chrome', // the tests run only in Google Chrome, the one installed on this computer
    locale: 'en-US',
    timezoneId: 'Asia/Dhaka',
    viewport: { width: 1366, height: 860 },
    acceptDownloads: true,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    actionTimeout: 15_000,
  },
  projects: [
    { name: 'headed', use: { headless: false, pauseMs: 3000, launchOptions: { slowMo: 150 } } },
    { name: 'headless', use: { headless: true, pauseMs: 0 } },
  ],
  webServer: {
    // Builds the React app, then starts the server that serves it and the API
    command: 'npm --prefix ../client run build && node ../scripts/start.js',
    url: `${BASE_URL}/api/health`,
    reuseExistingServer: Boolean(process.env.E2E_REUSE_SERVER), // only for working on the tests: use a test server that is already running
    timeout: 180_000,
    stdout: 'ignore',
    stderr: 'pipe',
    env: {
      PORT: String(PORT),
      NODE_ENV: 'production',
      DB_MODE: 'memory', // never the real database
      DB_CONNECTION_URL: '',
      SEED_SAMPLE_DATA: 'false',
      APP_PASSWORD: '', // no extra browser password prompt
    },
  },
});
