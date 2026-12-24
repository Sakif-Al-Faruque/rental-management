// The test runner, with the parts every test file uses:
//   api    – sets up data through the app's API (see api.js)
//   app    – the page objects, one per screen (see ../pages)
//   pause  – in headed runs, waits 3 seconds after each test so you can see how it ended
import { test as base, expect } from '@playwright/test';
import { Api } from './api.js';
import { App } from '../pages/App.js';

export const test = base.extend({
  // Set per project in playwright.config.js: 3000 for headed, 0 for headless
  pauseMs: [0, { option: true }],

  api: async ({}, use) => {
    const api = await Api.create();
    await use(api);
    await api.dispose();
  },

  app: async ({ page }, use) => {
    await use(new App(page));
  },

  // Runs around every test, after its own steps
  pause: [
    async ({ page, pauseMs }, use) => {
      await use();
      if (pauseMs && !page.isClosed()) await page.waitForTimeout(pauseMs);
    },
    { auto: true },
  ],
});

export { expect };
