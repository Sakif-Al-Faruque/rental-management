# Rent Management – end-to-end tests (Playwright)

The automated version of the manual test cases in `docs/Rent-Management-Test-Cases.xlsx`.
Every test is named after a test case in the workbook (`TC-023 · Collect full rent`) and takes its
title, steps, data and expected outcome from it. The handy guide is `docs/Rent-Management-Test-Automation-Guide.pdf`.

## Run

From the project folder:

```
npm run test:e2e:setup      # once: installs Playwright (the tests run in your installed Google Chrome)
npm run test:e2e            # headed: watch it in a browser window, 3 seconds after each test
npm run test:e2e:headless   # the same, without a window
npm run test:e2e:report     # opens the HTML report of the last run
```

Run one scenario or case: `cd e2e`, then `npx playwright test tests/05-rent-collection.spec.js --project=headed`
or `npx playwright test -g "TC-023" --project=headed`.

The tests start their own copy of the app on http://localhost:5099 with an in-memory store, so they never touch the
real MySQL data. Port 5099 must be free.

## Outcome

- Terminal: one line per test, then the totals.
- `report/`: the HTML report, with a screenshot and a trace of each failure.
- `results/Rent-Management-Test-Results.xlsx`: the workbook with Actual Outcome and Status filled in.

## Layout

```
playwright.config.js   headed / headless projects, the test server
pages/                 page objects (POM): one class per screen, all in App.js
tests/                 one spec file per test scenario of the workbook
support/
  fixtures.js          test + expect with api, app and the 3-second pause
  api.js               sets up data through the app's API
  testcases.js         reads the workbook: tc('TC-023'), details('TC-023')
  excel.js             a tiny .xlsx reader, no extra libraries
  excel-report.js      writes results/Rent-Management-Test-Results.xlsx
  env.js, dates.js, files.js, scenarios.js
```

To add a test: add the row to the workbook first, then `test(tc('TC-139'), details('TC-139'), async ({ app, api }) => { … })`.
