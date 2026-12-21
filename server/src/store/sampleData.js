// Dummy data used to seed an empty SQL database and the in-memory demo store.
// Payments are generated for the last 6 months relative to today, so the page always has data.

export const sampleProperties = [
  { name: 'Apartment 1A', type: 'apartment', location: 'dhaka', address: '12 Green Road, Floor 1', monthly_rent: 18000, due_day: 5, notes: 'Lease renews in March' },
  { name: 'Apartment 2B', type: 'apartment', location: 'dhaka', address: '12 Green Road, Floor 2', monthly_rent: 20000, due_day: 5, notes: null },
  { name: 'Apartment 2C', type: 'apartment', location: 'dhaka', address: '12 Green Road, Floor 2', monthly_rent: 19500, due_day: 7, notes: 'Pays by bank transfer' },
  { name: 'Apartment 3A', type: 'apartment', location: 'dhaka', address: '12 Green Road, Floor 3', monthly_rent: 22000, due_day: 10, notes: null },
  { name: 'Apartment 3B', type: 'apartment', location: 'dhaka', address: '12 Green Road, Floor 3', monthly_rent: 22000, due_day: 10, notes: 'Repainting, available next month' },
  { name: 'Penthouse 4A', type: 'apartment', location: 'dhaka', address: '12 Green Road, Floor 4', monthly_rent: 35000, due_day: 1, notes: 'Includes parking spot #4' },
  { name: 'Shop G-01', type: 'shop', location: 'ishwardi', address: 'Market Street, Ground Floor', monthly_rent: 15000, due_day: 1, notes: null },
  { name: 'Shop G-02', type: 'shop', location: 'ishwardi', address: 'Market Street, Ground Floor', monthly_rent: 12000, due_day: 1, notes: 'Often pays late' },
  { name: 'Shop G-03', type: 'shop', location: 'ishwardi', address: 'Market Street, Ground Floor', monthly_rent: 14000, due_day: 3, notes: null },
  { name: 'Shop F-01', type: 'shop', location: 'ishwardi', address: 'Market Street, First Floor', monthly_rent: 11000, due_day: 1, notes: 'Vacant since last tenant left' },
];

// [propertyIndex, name, phone, nid, family members, moved in (months ago), advance rent, left (months ago)]
const TENANTS = [
  [9, 'Old Town Books', '555-0100', '1990000010', null, 30, 22000, 8],
  [0, 'Alex Morgan', '555-0101', '1990000011', 4, 28, 36000],
  [1, 'Sam Rivera', '555-0102', '1990000012', 2, 26, 40000],
  [2, 'Priya Nair', '555-0105', '1990000013', 3, 25, 39000],
  [3, 'Jordan Lee', '555-0106', '1990000014', 5, 27, null],
  [5, 'Chris Taylor', '555-0107', '1990000015', null, 19, 70000],
  [6, 'Corner Traders', '555-0103', '1990000016', null, 29, 45000],
  [7, 'City Pharmacy', '555-0104', '1990000017', null, 24, 24000],
  [8, 'Fresh Bakes Cafe', '555-0108', '1990000018', null, 15, 42000],
];

// Returns [{ index, ...tenant }] where index points into sampleProperties.
export const sampleTenants = (now = new Date()) =>
  TENANTS.map(([index, name, phone, nid, family_members, since, advance_rent, left]) => ({
    index,
    name,
    nid,
    phone,
    family_members,
    company_name: null,
    company_type: null,
    onboarded_on: `${periodOf(monthStart(now, since))}-01`,
    advance_rent,
    left_on: left === undefined ? null : `${periodOf(monthStart(now, left))}-28`,
  }));

const METHODS = { 0: 'cash', 1: 'bank', 2: 'bank', 3: 'mobile', 5: 'bank', 6: 'mobile', 7: 'cash', 8: 'cheque' };

// Exceptions to "paid in full": [propertyIndex, monthsAgo] -> list of amounts (empty = unpaid)
const EXCEPTIONS = {
  '1,0': [10000], //            2B: partial this month
  '2,0': [], //                 2C: nothing yet this month
  '2,1': [], //                 2C: missed last month (arrears)
  '5,0': [20000, 15000], //     Penthouse: paid in two installments
  '7,0': [], //                 G-02: overdue this month
  '7,1': [6000], //             G-02: partial last month
  '7,3': [8000, 4000], //       G-02: paid in two parts
  '8,0': [7000], //             G-03: partial this month
  '7,9': [6000], //             G-02: partial
  '7,15': [], //                G-02: missed
  '2,13': [10000], //           2C: partial
  '3,19': [], //                3A: missed
};

// Tenancies that are not "always occupied" over the sample history: index -> occupied(monthsAgo)
const OCCUPIED = {
  4: () => false, //        3B: vacant
  5: (ago) => ago < 20, //  Penthouse: tenant moved in 20 months ago
  8: (ago) => ago < 16, //  Shop G-03: tenant moved in 16 months ago
  9: (ago) => ago >= 8, //  Shop F-01: tenant left 8 months ago (now vacant)
};

const HISTORY_MONTHS = 24; // sample history covers this month and the previous 23
const pad = (n) => String(n).padStart(2, '0');

const monthStart = (now, ago) => new Date(now.getFullYear(), now.getMonth() - ago, 1);
const periodOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;

// Returns [{ index, period, amount, paid_on, method, note }] where index points into sampleProperties.
export function samplePayments(now = new Date()) {
  const payments = [];
  for (let ago = HISTORY_MONTHS - 1; ago >= 0; ago--) {
    const d = monthStart(now, ago);
    const period = periodOf(d);
    sampleProperties.forEach((p, index) => {
      const occupied = OCCUPIED[index] ? OCCUPIED[index](ago) : true;
      if (!occupied) return;
      // Rents went up ~5% at the start of the current year
      const rent = d.getFullYear() < now.getFullYear() ? Math.round((p.monthly_rent * 0.95) / 100) * 100 : p.monthly_rent;
      const amounts = EXCEPTIONS[`${index},${ago}`] ?? [rent];
      amounts.forEach((amount, i) => {
        // Pay a few days around the due day; never in the future
        let day = Math.min(28, Math.max(1, p.due_day + ((index + ago) % 4) - 1 + i * 6));
        if (ago === 0) day = Math.min(day, now.getDate());
        payments.push({
          index,
          period,
          amount,
          paid_on: `${period}-${pad(day)}`,
          method: METHODS[index] || 'cash',
          note: amounts.length > 1 ? `Installment ${i + 1} of ${amounts.length}` : null,
        });
      });
    });
  }
  return payments;
}

// One-off expenses: [propertyIndex | null (building/general), monthsAgo, category, amount, description, vendor, day]
const ONE_OFF_EXPENSES = [
  [0, 22, 'maintenance', 9500, 'Repainting before new lease', 'BrightWalls Painters', 6],
  [null, 21, 'maintenance', 14000, 'Lift annual maintenance contract', 'UpLift Services', 10],
  [5, 20, 'maintenance', 22000, 'Penthouse renovation before move-in', 'HomeCraft Builders', 4],
  [null, 17, 'maintenance', 45000, 'Roof waterproofing', 'TopSeal Roofing', 12],
  [8, 16, 'repair', 12500, 'Shop fit-out repairs for new tenant', 'HomeCraft Builders', 8],
  [6, 13, 'insurance', 8500, 'Annual shop insurance', 'SafeGuard Insurance', 20],
  [null, 12, 'insurance', 16000, 'Building insurance (annual)', 'SafeGuard Insurance', 5],
  [3, 10, 'repair', 4200, 'Water heater replacement', 'QuickFix Plumbing', 17],
  [null, 9, 'maintenance', 14500, 'Lift annual maintenance contract', 'UpLift Services', 10],
  [9, 8, 'maintenance', 7000, 'Cleanup after tenant moved out', 'Sparkle Cleaning Co.', 15],
  [2, 7, 'repair', 2900, 'Kitchen cabinet hinge repairs', 'HandyFix', 21],
  [8, 5, 'repair', 3500, 'Electrical rewiring for oven', 'Volt Electricians', 11],
  [0, 4, 'repair', 2500, 'Fixed leaking kitchen tap', 'QuickFix Plumbing', 9],
  [7, 3, 'repair', 7200, 'Shutter motor replacement', 'Metro Shutters', 14],
  [5, 2, 'maintenance', 4800, 'AC servicing (3 units)', 'CoolAir Services', 6],
  [null, 2, 'maintenance', 12000, 'Water tank cleaning and pump service', 'AquaCare', 8],
  [4, 1, 'maintenance', 18000, 'Repainting whole unit', 'BrightWalls Painters', 12],
  [6, 1, 'insurance', 9000, 'Annual shop insurance', 'SafeGuard Insurance', 20],
  [4, 0, 'maintenance', 6500, 'New bathroom fittings', 'QuickFix Plumbing', 3],
  [1, 0, 'repair', 1800, 'Replaced broken window glass', 'ClearView Glass', 2],
  [null, 0, 'other', 1500, 'Security camera storage subscription', 'SecureCam', 1],
];

// Common-area electricity is higher in summer (AC) and mid-winter (heating/lighting)
const UTILITY_BY_MONTH = [4900, 4300, 3900, 3800, 4400, 5600, 6200, 6100, 5000, 4100, 4200, 4800];

// Returns [{ index, category, amount, spent_on, description, vendor }]; index is null for building-wide costs.
export function sampleExpenses(now = new Date()) {
  const expenses = [];
  const add = (index, ago, category, amount, description, vendor, day) => {
    if (ago === 0 && day > now.getDate()) return; // never in the future
    expenses.push({
      index,
      category,
      amount,
      spent_on: `${periodOf(monthStart(now, ago))}-${pad(day)}`,
      description,
      vendor,
    });
  };
  for (let ago = HISTORY_MONTHS - 1; ago >= 0; ago--) {
    const d = monthStart(now, ago);
    const lastYear = d.getFullYear() < now.getFullYear();
    add(null, ago, 'cleaning', lastYear ? 2800 : 3000, 'Common area cleaning', 'Sparkle Cleaning Co.', 2);
    add(null, ago, 'utilities', UTILITY_BY_MONTH[d.getMonth()] + (lastYear ? -300 : 0), 'Common area electricity', 'City Power', 15);
    if (d.getMonth() % 3 === 2) {
      // Quarterly property tax for every unit (Mar, Jun, Sep, Dec)
      sampleProperties.forEach((p, index) =>
        add(index, ago, 'tax', Math.round(p.monthly_rent * 0.3), 'Quarterly property tax', 'City Council', 20)
      );
    }
  }
  for (const e of ONE_OFF_EXPENSES) add(...e);
  return expenses.sort((a, b) => a.spent_on.localeCompare(b.spent_on));
}
