// The sample data of Settings → Load sample data: 100 properties in both locations with 3 months of history.
// This month's rent is still due everywhere; of the 2 months before, some rent was collected and some was not.
// Expenses are the same: those of earlier months are confirmed, this month's are requests waiting to be confirmed.
// The same input always gives the same data, so every load looks alike. Used by both stores.
import { todayInBangladesh } from '../validate.js';

const MONTHS = 3; // this month and the 2 before

// A small seeded random number generator (mulberry32)
function randomOf(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pad = (n) => String(n).padStart(2, '0');
const shift = (period, step) => {
  const [y, m] = period.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + step, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
};

const AREAS = {
  dhaka: ['Dhanmondi', 'Gulshan', 'Banani', 'Mirpur', 'Uttara', 'Mohammadpur', 'Bashundhara', 'Motijheel'],
  ishwardi: ['Station Road', 'Pakshi', 'Rooppur', 'Fakir Para', 'College Road', 'Bazar Para'],
};
const BUILDINGS = ['Green View', 'Lake Side', 'Rose Garden', 'Sunrise Tower', 'Palm Court', 'River View', 'Shanti Nibash', 'City Heights'];
const MARKETS = ['New Market', 'City Plaza', 'Station Market', 'Central Bazar', 'Trade Center'];
const FIRST = ['Rahim', 'Karim', 'Nusrat', 'Farhana', 'Tanvir', 'Sadia', 'Imran', 'Ayesha', 'Rafiq', 'Mitu', 'Hasan', 'Sumaiya', 'Jahid', 'Rupa', 'Shakil', 'Lima', 'Arif', 'Nadia', 'Sohel', 'Tania'];
const LAST = ['Ahmed', 'Hossain', 'Rahman', 'Islam', 'Chowdhury', 'Akter', 'Uddin', 'Khan', 'Sarker', 'Mia'];
const SHOPS = ['Traders', 'Telecom', 'Pharmacy', 'Fashion', 'Electronics', 'Sweets', 'Book House', 'Tailors', 'Hardware', 'Bakery'];
const SHOP_TYPES = { Traders: 'Wholesale', Telecom: 'Mobile shop', Pharmacy: 'Pharmacy', Fashion: 'Clothing', Electronics: 'Electronics', Sweets: 'Food', 'Book House': 'Books', Tailors: 'Tailoring', Hardware: 'Hardware', Bakery: 'Food' };
const METHODS = ['cash', 'cash', 'bank', 'mobile'];

const REPAIRS = [
  ['repair', 'Fixed leaking kitchen tap', 'QuickFix Plumbing', 800, 3000],
  ['repair', 'Replaced broken window glass', 'ClearView Glass', 1200, 4000],
  ['repair', 'Electrical wiring repair', 'Volt Electricians', 1500, 6000],
  ['repair', 'Shutter motor repair', 'Metro Shutters', 2500, 8000],
  ['maintenance', 'AC servicing', 'CoolAir Services', 1500, 5000],
  ['maintenance', 'Repainting', 'BrightWalls Painters', 6000, 20000],
  ['maintenance', 'Water pump service', 'AquaCare', 1500, 4500],
  ['cleaning', 'Deep cleaning before new tenant', 'Sparkle Cleaning Co.', 1500, 4000],
  ['other', 'New door lock', 'HandyFix', 600, 2000],
];

/**
 * now: today as YYYY-MM-DD (Bangladesh). Returns { properties, tenants, charges, payments, expenses }:
 * tenants, charges, payments and expenses point to a property with `index` (null for building-wide expenses).
 * Payments carry their status; adminId is put in as the one who sent and received them.
 */
export function bigSample(adminId, now = todayInBangladesh()) {
  const random = randomOf(20261223);
  const pick = (list) => list[Math.floor(random() * list.length)];
  const between = (low, high, step = 100) => Math.round((low + random() * (high - low)) / step) * step;
  const month = now.slice(0, 7);
  const today = Number(now.slice(8, 10));
  const periods = Array.from({ length: MONTHS }, (_, i) => shift(month, i - MONTHS + 1)); // oldest first
  const dayIn = (period, day) => `${period}-${pad(period === month ? Math.min(day, today) : day)}`;

  const properties = [];
  const tenants = [];
  const charges = [];
  const payments = [];
  const expenses = [];

  for (let i = 0; i < 100; i++) {
    const location = i % 5 < 3 ? 'dhaka' : 'ishwardi'; // 60 in Dhaka, 40 in Ishwardi
    const shop = i % 4 === 3;
    const area = pick(AREAS[location]);
    const n = Math.floor(i / 2) + 1;
    const rent = shop ? between(location === 'dhaka' ? 15000 : 8000, location === 'dhaka' ? 45000 : 20000, 500) : between(location === 'dhaka' ? 14000 : 7000, location === 'dhaka' ? 40000 : 16000, 500);
    // Names are unique: a shop's number and an apartment's building and floor never repeat
    properties.push(
      shop
        ? { name: `Shop ${String.fromCharCode(65 + (i % 6))}-${pad(n)}`, type: 'shop', location, address: `${pick(MARKETS)}, ${area}`, monthly_rent: rent, due_day: pick([1, 5, 7, 10]), notes: null }
        : { name: `${BUILDINGS[i % BUILDINGS.length]} ${Math.floor(i / BUILDINGS.length) + 1}${'ABCD'[i % 4]}`, type: 'apartment', location, address: `House ${between(1, 120, 1)}, ${area}`, monthly_rent: rent, due_day: pick([1, 5, 7, 10]), notes: null }
    );

    if (i % 11 === 10) continue; // about 1 in 11 is vacant
    // Most tenants came 2 months ago or earlier; some only last month
    const since = random() < 0.85 ? periods[0] : periods[1];
    const name = `${pick(FIRST)} ${pick(LAST)}`;
    const business = shop ? `${pick(LAST)} ${pick(SHOPS)}` : null;
    tenants.push({
      index: i,
      name,
      nid: String(between(1000000000, 9999999999, 1)),
      phone: `01${pick([3, 5, 7, 8, 9])}${String(between(10000000, 99999999, 1))}`,
      family_members: shop ? null : between(1, 6, 1),
      company_name: business,
      company_type: business ? SHOP_TYPES[business.split(' ').slice(1).join(' ')] ?? 'Shop' : null,
      onboarded_on: `${since}-01`,
      advance_rent: rent * 2,
      left_on: null,
      passport: null,
    });

    for (const period of periods.filter((p) => p >= since)) {
      charges.push({ index: i, period, amount: rent });
      if (period === month) continue; // this month's rent is still due
      const old = period === periods[0];
      const luck = random();
      // Two months ago most paid; last month fewer did
      const amounts = luck < (old ? 0.7 : 0.55) ? [rent] : luck < (old ? 0.82 : 0.7) ? [Math.round(rent / 2 / 500) * 500] : [];
      for (const amount of amounts) {
        const paidDay = Math.min(28, properties[i].due_day + Math.floor(random() * 8));
        const payment = { index: i, period, amount, paid_on: dayIn(period, paidDay), method: pick(METHODS), note: amount < rent ? 'Part payment' : null, status: 'collected' };
        // Older collections were handed over and received; last month's are partly sent on
        const step = old ? 'received' : random() < 0.5 ? 'pending' : 'collected';
        if (step !== 'collected') {
          const on = dayIn(shift(period, 1), 2 + Math.floor(random() * 5));
          Object.assign(payment, { status: step, sent_on: on, sent_at: new Date(`${on}T10:00:00Z`), sent_method: 'cash', sent_note: null, sent_by: adminId });
          if (step === 'received') Object.assign(payment, { received_on: on, received_at: new Date(`${on}T12:00:00Z`), received_method: 'cash', received_note: null, received_by: adminId });
        }
        payments.push(payment);
      }
    }
  }

  // Expenses: running costs of both locations every month, and repairs of single properties
  for (const period of periods) {
    const status = period === month ? 'pending' : 'confirmed';
    const add = (index, category, amount, day, description, vendor) => {
      if (period === month && day > today) return; // never in the future
      expenses.push({ index, category, amount, spent_on: `${period}-${pad(day)}`, description, vendor, status, petty_cash: null });
    };
    add(null, 'utilities', between(9000, 14000), 15, 'Common area electricity, Dhaka', 'DESCO');
    add(null, 'utilities', between(4000, 7000), 15, 'Common area electricity, Ishwardi', 'NESCO');
    add(null, 'cleaning', 6000, 2, 'Common area cleaning, Dhaka', 'Sparkle Cleaning Co.');
    add(null, 'cleaning', 3500, 2, 'Common area cleaning, Ishwardi', 'Sparkle Cleaning Co.');
    add(null, 'maintenance', between(3000, 6000), 8, 'Generator fuel and service', 'PowerPlus');
    add(null, 'other', 12000, 1, 'Security guards', 'SafeHands Security');
    const count = 14 + Math.floor(random() * 8);
    for (let k = 0; k < count; k++) {
      const [category, description, vendor, low, high] = pick(REPAIRS);
      add(Math.floor(random() * 100), category, between(low, high), 1 + Math.floor(random() * 28), description, vendor);
    }
  }
  expenses.sort((a, b) => a.spent_on.localeCompare(b.spent_on));
  return { properties, tenants, charges, payments, expenses };
}
