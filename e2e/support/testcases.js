// The manual test cases from the Excel workbook. Every automated test is named after one of them:
//   test(tc('TC-023'), ...)  →  "TC-023 · Collect full rent", in a group named after its scenario
// and carries its test data and expected outcome in the report.
import { TEST_CASE_FILE } from './env.js';
import { readTable } from './excel.js';

const rows = readTable(TEST_CASE_FILE, 'Test Cases');
const byId = new Map(rows.map((r) => [r['TC ID'], r]));
if (!byId.size) throw new Error(`No test cases found in ${TEST_CASE_FILE.pathname}`);

/** The test case with this ID, as written in the workbook */
export function testCase(id) {
  const row = byId.get(id);
  if (!row) throw new Error(`Test case ${id} is not in the workbook (sheet "Test Cases"). Add it there first.`);
  return {
    id,
    scenario: row['Test Scenario'],
    title: row['Test Case Title'],
    steps: row['Test Steps'],
    data: row['Test Data'],
    expected: row['Expected Outcome'],
  };
}

/** The test's name in the report */
export const tc = (id) => `${id} · ${testCase(id).title}`;

/** The report shows the steps, data and expected outcome from the workbook beside each test */
export const details = (id) => {
  const t = testCase(id);
  return {
    annotation: [
      { type: 'Test steps', description: t.steps },
      { type: 'Test data', description: t.data },
      { type: 'Expected outcome', description: t.expected },
    ],
  };
};

export const allTestCases = () => [...byId.keys()];
