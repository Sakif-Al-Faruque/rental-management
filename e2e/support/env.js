// Where the test copy of the app runs, and the accounts the tests use. Only test data: nothing real.
export const PORT = Number(process.env.E2E_PORT || 5099);
export const BASE_URL = `http://localhost:${PORT}`;

export const ADMIN = { username: 'admin', email: 'admin@test.com', phone: '01700000000', password: 'Admin@1234' };
export const STAFF = { username: 'staff1', email: 'staff1@test.com', phone: '01711111111', password: 'Staff@1234', location: 'dhaka' };

// The Excel workbook the tests take their test case titles and expected outcomes from
export const TEST_CASE_FILE = new URL('../../docs/Rent-Management-Test-Cases.xlsx', import.meta.url);

// A 1x1 PNG, small enough for a staff photo (the app allows under 10 KB)
export const TINY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
