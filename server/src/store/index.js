// Picks the data store based on DB_MODE:
//   auto     (default) use the SQL database; if it can't be reached at startup, use in-memory demo data
//   database always use the SQL database, retrying until it is available
//   memory   always use in-memory demo data
//   When live, the default is "database", so real entries can never end up in temporary demo data.
// The connection comes from DB_CONNECTION_URL, or DATABASE_URL (the name Hostinger's database wizard uses).
// Without either, the separate DB_DIALECT, DB_HOST, DB_PORT, DB_USER, DB_PASSWORD and DB_NAME settings are used.
import { isProduction } from '../env.js';
import { createSqlStore, DIALECTS } from './sql.js';
import { createMemoryStore } from './memory.js';

const env = process.env;

// mysql://user:password@host:3306/database -> the same settings as the DB_* variables
function parseDatabaseUrl(name, value) {
  // Errors never include the value, because it contains the password and would end up in the logs
  if (!URL.canParse(value)) {
    throw new Error(`${name} is not valid. Use mysql://user:password@host:3306/database, and encode special characters in the password.`);
  }
  const url = new URL(value);
  const decode = (s) => {
    try { return decodeURIComponent(s); } catch { return s; }
  };
  return {
    DB_DIALECT: url.protocol.replace(':', '').replace('postgresql', 'postgres'),
    DB_HOST: url.hostname,
    DB_PORT: url.port,
    DB_USER: decode(url.username),
    DB_PASSWORD: decode(url.password),
    DB_NAME: decode(url.pathname.slice(1)),
  };
}

const urlName = ['DB_CONNECTION_URL', 'DATABASE_URL'].find((name) => env[name]);
const db = urlName ? parseDatabaseUrl(urlName, env[urlName]) : env;
const dialect = (db.DB_DIALECT || 'mysql').toLowerCase();
if (!Object.hasOwn(DIALECTS, dialect)) {
  throw new Error(`Unknown database type "${dialect}". Use one of: ${Object.keys(DIALECTS).join(', ')}`);
}
const { label, port, user } = DIALECTS[dialect];

const config = {
  dialect,
  host: db.DB_HOST || '127.0.0.1',
  port: Number(db.DB_PORT || port),
  user: db.DB_USER || user,
  password: db.DB_PASSWORD || '',
  database: db.DB_NAME || 'rental_management',
};

const mode = (env.DB_MODE || (isProduction ? 'database' : 'auto')).toLowerCase();
if (!['auto', 'database', 'memory'].includes(mode)) {
  throw new Error(`Unknown DB_MODE "${mode}". Use one of: auto, database, memory`);
}

let store = null;
let activeMode = null; // 'database' | 'demo'
let lastError = null;

export const getStore = () => store;

export function storeStatus() {
  return { connected: Boolean(store), mode: activeMode, database: label, error: store ? null : lastError };
}

function useMemory(reason) {
  store = createMemoryStore();
  activeMode = 'demo';
  console.log(`[db] ${reason}Using in-memory demo data (changes are not saved).`);
}

async function tryDatabase() {
  try {
    store = await createSqlStore(config);
    activeMode = 'database';
    lastError = null;
    console.log(`[db] Connected to ${label} at ${config.host}:${config.port}, database "${config.database}"`);
    return true;
  } catch (err) {
    lastError = err.original?.code || err.message;
    return false;
  }
}

export async function initStore(retryMs = 5000) {
  if (mode === 'memory') return useMemory('DB_MODE=memory. ');
  if (await tryDatabase()) return;
  if (mode === 'auto') return useMemory(`Cannot connect to ${label} (${lastError}). `);
  // mode === 'database': keep retrying
  while (!store) {
    console.error(`[db] Cannot connect to ${label} (${lastError}). Check the database settings. Retrying in ${retryMs / 1000}s...`);
    await new Promise((r) => setTimeout(r, retryMs));
    await tryDatabase();
  }
}
