# Infrastructure

The standard setup for my web apps: Express backend, React frontend, MySQL database. `npm start` runs everything locally, and a push to GitHub deploys it live on Hostinger.

**How to use this file:** copy it into an empty folder, open Claude Code there, and describe only the app:

> Read infra.md and build this app: (what it should do)

## Instructions for the AI assistant

The user describes only what the app should do. Everything about structure, tools, commands and deployment is decided in this file. Follow it, and don't ask the user about it.

**The result must always meet these requirements**

1. `npm start` is the only command needed locally, also right after cloning. It installs the backend and frontend, creates `server/.env`, and runs both. The database and tables are created on startup.
2. A push to `main` is all that is needed to update the live site, once the one-time Hostinger setup in section 6 is done. Never add a manual build, upload or migration step.
3. The folder structure is the one in section 2. The backend's dependencies go in the root `package.json`, and the frontend's in `client/package.json`.
4. All rules in section 7 are followed.

**Setting up a new project**

1. Create every file in section 4 exactly as written. Change only the names: `my-app`, `my_app`, `My App`, and `name` in both `package.json` files.
2. If port 5000 or 5173 is in use on this computer, choose free ports and change them in all the places listed in section 5. Don't stop the user's other programs.
3. Run `npm start`. If the database can't be reached, ask the user to put their MySQL password in `server/.env` themselves. Never ask for it in the chat, and never print it.
4. Check that the `items` example works, then replace it with the app's real data and pages, following Phase 3 in section 3. Leave no `items` code behind.
5. If the app needs accounts, an activity log, demo data or similar, reuse the code listed in section 8 instead of inventing a new way. If it has no login of its own, tell the user to set `APP_PASSWORD` before going live.
6. Make every page work on a phone (375px wide) as well as on a computer.

**Before saying it is finished**

- `npm start` works, and data is still there after a restart.
- `npm run build` and then `npm run start:prod` work, with the page and the API on one port.
- The app also starts when loaded the way Hostinger does it: `NODE_ENV=production`, then `node -e "require('./scripts/start.js')"`.
- `git status` doesn't list `.env`, `node_modules` or `dist`.
- `README.md` says in a few lines what the app does and how to start it.

**Git and going live**

- Commit and push only when the user asks, because a push changes the live site.
- For the first deployment, give the user the steps in section 6 with the real names filled in. Creating the GitHub repository, the Hostinger database and the Hostinger app needs their accounts.

**Ask the user only** about what the app should do, when the answer changes what you build.

## 1. Overview

| Part | Technology | Where |
| --- | --- | --- |
| Backend | Node.js 22.12+, Express 4 | `server/` |
| Frontend | React 19, Vite 7 | `client/` |
| Database | MySQL 8 (or PostgreSQL) through Sequelize 6 | `server/src/store/` |
| Start script | One file for local and live | `scripts/start.js` |
| Hosting | Hostinger Node.js app, deployed from GitHub | hPanel |

```
LOCAL  (npm start)                          LIVE  (Hostinger)

Browser                                     Browser
   |                                           |
Vite :5173   React, instant reload          Express :PORT
   |  /api is passed on                        |-- /api/*   API
Express :5000   restarts on save               |-- /*       built React app (client/dist)
   |                                           |
MySQL on your computer                      Hostinger MySQL
```

Locally two servers run. Live there is only one, and it serves both the API and the built frontend. The browser always calls `/api/...` on its own address, so no CORS setup and no API address in the frontend are needed.

## 2. Folder structure

```
my-app/
├── package.json            backend dependencies and all commands
├── package-lock.json       commit this
├── .gitignore
├── infra.md                this file
├── CLAUDE.md               makes Claude Code read infra.md every time
├── README.md
├── scripts/
│   └── start.js            starts local or live mode; Hostinger's entry file
├── server/
│   ├── .env                your real settings, NEVER committed
│   ├── .env.example        the template, committed
│   └── src/
│       ├── env.js          loads the settings
│       ├── index.js        Express app: middleware, routes, static files, start
│       ├── auth.js         access control
│       ├── validate.js     input checks and HttpError
│       ├── routes/         one file per resource
│       └── store/          the only place that talks to the database
│           ├── index.js    reads the connection URL, connects, retries
│           ├── models.js   tables
│           └── sql.js      queries
└── client/
    ├── package.json        frontend dependencies only
    ├── package-lock.json   commit this
    ├── vite.config.js      dev server and /api proxy
    ├── index.html
    └── src/
        ├── main.jsx
        ├── App.jsx
        ├── api.js          the only place that calls the backend
        ├── pages/
        └── components/
```

The backend's dependencies are in the **root** `package.json` because Hostinger installs that one. The frontend has its own, installed by the build command.

## 3. Roadmap

### Phase 1: Prepare the computer (once)

- [ ] Node.js 22.12 or newer (`node -v`) and Git
- [ ] MySQL 8: `winget install Oracle.MySQL`, then run MySQL Configurator and set a root password
- [ ] MySQL is running. If its Windows service (often `MySQL84`) is stopped, run `net start MySQL84` in an administrator terminal

### Phase 2: Create the project

- [ ] Create the folder and the files from section 4
- [ ] Run `npm start`. It creates `server/.env`, installs everything and opens http://localhost:5173
- [ ] Put your MySQL password in `server/.env` and save. The database and tables are created automatically
- [ ] Add an item on the page, restart, and check that it is still there

### Phase 3: Build your features

For each new kind of data:

1. Add the table in `server/src/store/models.js`
2. Add its queries in `server/src/store/sql.js`
3. Add an input check in `server/src/validate.js`
4. Add a route file in `server/src/routes/` and register it in `server/src/index.js`
5. Add the calls to `client/src/api.js`, then build the page

### Phase 4: Protect it

- [ ] Decide who may see and change the data **before** going live (see section 7)

### Phase 5: Put it on GitHub

- [ ] `git init -b main`, then `git add .` and `git status`
- [ ] Check that `server/.env`, `node_modules` and `dist` are **not** listed, and that both `package-lock.json` files are
- [ ] Commit, create an empty GitHub repository, then push:

```bash
git commit -m "first commit"
git remote add origin https://github.com/YOUR-NAME/my-app.git
git push -u origin main
```

### Phase 6: Put it live

- [ ] Rehearse locally: `npm run build`, then `npm run start:prod`, and open http://localhost:5000
- [ ] Follow section 6
- [ ] Open the live site and test adding, changing and reloading data

### Phase 7: Every change after that

1. Change and test it with `npm start`
2. `git add .`, `git commit -m "what changed"`, `git push`
3. Hostinger builds and deploys it automatically
4. Check the deployment in hPanel and reload the site with `Ctrl+F5`

## 4. Starter files

### Root

#### `package.json`

```json
{
  "name": "my-app",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "main": "scripts/start.js",
  "scripts": {
    "start": "node scripts/start.js dev",
    "build": "npm --prefix client install --include=dev --no-audit --no-fund && npm --prefix client run build",
    "start:prod": "node scripts/start.js"
  },
  "engines": {
    "node": ">=22.12.0"
  },
  "dependencies": {
    "dotenv": "^16.4.5",
    "express": "^4.21.2",
    "mysql2": "^3.11.5",
    "pg": "^8.23.1",
    "sequelize": "^6.37.8"
  }
}
```

`--include=dev` is needed because Vite is a dev dependency, which npm skips when `NODE_ENV=production`.

#### `CLAUDE.md`

Claude Code reads this file at the start of every session, so the rules here also apply to later changes.

```md
@infra.md
```

#### `.gitignore`

```gitignore
node_modules/
dist/
*.log

# Secrets: never commit real settings, only the example
.env
.env.*
!.env.example
```

#### `scripts/start.js`

Use it unchanged.

```js
// Starts the app in one of two modes:
//
//   npm start               Local development. Creates server/.env, installs what is missing, then runs
//                           the API (auto-restart) and the React dev server together.
//   node scripts/start.js   Live (Hostinger's entry file). Runs one Express server that serves both the
//                           API and the built React app. Run `npm run build` first.
//
// Hostinger loads this file with require(), which fails on top-level await. Don't use it here or in server/src.
//
// Only Node's own modules are imported here, because in development nothing may be installed yet.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, copyFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const development = process.argv.includes('dev') && process.env.NODE_ENV !== 'production';

if (development) {
  startDevelopment();
} else {
  process.env.NODE_ENV = 'production';
  import('../server/src/index.js').catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

function needsInstall(dir) {
  // npm writes this file at the end of every install
  const marker = join(dir, 'node_modules', '.package-lock.json');
  return !existsSync(marker) || statSync(join(dir, 'package.json')).mtimeMs > statSync(marker).mtimeMs;
}

function startDevelopment() {
  const envFile = join(root, 'server', '.env');
  if (!existsSync(envFile)) {
    copyFileSync(join(root, 'server', '.env.example'), envFile);
    console.log('[setup] Created server/.env from .env.example: edit it to set your database credentials.');
  }

  for (const [name, dir] of [['server', root], ['client', join(root, 'client')]]) {
    if (!needsInstall(dir)) continue;
    console.log(`[setup] Installing ${name} dependencies...`);
    // Run through the shell so npm resolves on every platform
    const r = spawnSync('npm install --no-audit --no-fund', { cwd: dir, stdio: 'inherit', shell: true });
    if (r.status !== 0) {
      console.error(`[setup] npm install failed for the ${name}`);
      process.exit(r.status ?? 1);
    }
  }

  const children = [];
  let stopping = false;
  const shutdown = (code) => {
    if (stopping) return;
    stopping = true;
    for (const c of children) {
      if (c.exitCode !== null) continue;
      if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(c.pid), '/T', '/F'], { stdio: 'ignore' });
      else c.kill('SIGTERM');
    }
    process.exit(code);
  };

  const run = (name, color, child) => {
    const prefix = `\x1b[${color}m[${name}]\x1b[0m `;
    const pipe = (stream, out) => {
      let buf = '';
      stream.on('data', (d) => {
        buf += d.toString();
        const lines = buf.split(/\r?\n/);
        buf = lines.pop();
        for (const line of lines) out.write(prefix + line + '\n');
      });
    };
    pipe(child.stdout, process.stdout);
    pipe(child.stderr, process.stderr);
    child.on('exit', (code) => {
      console.log(`${prefix}exited with code ${code}`);
      shutdown(code ?? 0);
    });
    children.push(child);
  };

  process.on('SIGINT', () => shutdown(0));
  process.on('SIGTERM', () => shutdown(0));

  const serverArgs = ['--watch-path=server/src', '--watch-path=server/.env', 'server/src/index.js'];
  run('server', 36, spawn(process.execPath, serverArgs, { cwd: root }));
  run('client', 35, spawn('npm run dev', { cwd: join(root, 'client'), shell: true }));
  console.log('\n  App:  http://localhost:5173\n  API:  http://localhost:5000/api\n');
}
```

### Backend

#### `server/.env.example`

```ini
PORT=5000

# mysql://user:password@host:port/database  (or postgres://...)
# Encode special characters in the password: @ = %40, # = %23, / = %2F, % = %25
DB_CONNECTION_URL=mysql://root:your_password@127.0.0.1:3306/my_app

# Optional login prompt in front of the whole site (user name: admin)
APP_PASSWORD=
```

#### `server/src/env.js`

```js
// Loads settings from server/.env (or .env in the project root). Must be imported before anything that
// reads process.env. Real environment variables, such as those set in Hostinger, always win over the files.
import { join } from 'node:path';
import dotenv from 'dotenv';

const root = join(import.meta.dirname, '..', '..');
dotenv.config({ path: [join(root, 'server', '.env'), join(root, '.env')], quiet: true });

export const isProduction = process.env.NODE_ENV === 'production';
```

#### `server/src/validate.js`

```js
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function parseId(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'Invalid id');
  return id;
}

// Returns only the known fields, so nothing unexpected reaches the database
export function parseItem(body = {}) {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name || name.length > 120) throw new HttpError(400, 'Name must be 1-120 characters');
  return { name };
}
```

#### `server/src/auth.js`

```js
import { createHash, timingSafeEqual } from 'node:crypto';

const digest = (s) => createHash('sha256').update(s).digest();

// A browser login prompt in front of the whole site
export function passwordGate(user, password) {
  const expected = digest(`${user}:${password}`);
  return (req, res, next) => {
    const [scheme, encoded = ''] = (req.headers.authorization || '').split(' ');
    const given = digest(Buffer.from(encoded, 'base64').toString('utf8'));
    if (scheme.toLowerCase() === 'basic' && timingSafeEqual(given, expected)) return next();
    res.set('WWW-Authenticate', 'Basic realm="My App", charset="UTF-8"');
    res.status(401).send('Login required');
  };
}
```

#### `server/src/store/models.js`

```js
import { DataTypes } from 'sequelize';

// Use only portable column types, so the app works on MySQL and PostgreSQL
export function defineModels(sequelize) {
  const options = { timestamps: true, createdAt: 'created_at', updatedAt: false };

  const Item = sequelize.define('item', {
    name: { type: DataTypes.STRING(120), allowNull: false },
  }, { ...options, tableName: 'items' });

  return { Item };
}
```

#### `server/src/store/sql.js`

```js
import { Sequelize } from 'sequelize';
import { defineModels } from './models.js';

const isLocal = (host) => ['localhost', '127.0.0.1', '::1'].includes(host);

export const DIALECTS = {
  mysql: {
    port: 3306,
    missingDatabase: 'ER_BAD_DB_ERROR',
    adminDatabase: undefined, // MySQL can connect without choosing a database
    createOptions: { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' },
    // Needed for MySQL 8 logins without TLS; only safe on the same computer
    dialectOptions: (host) => (isLocal(host) ? { allowPublicKeyRetrieval: true } : {}),
  },
  postgres: {
    port: 5432,
    missingDatabase: '3D000',
    adminDatabase: 'postgres',
    createOptions: {},
    dialectOptions: () => ({}),
  },
};

const connect = ({ dialect, host, port, user, password }, database) =>
  new Sequelize(database, user, password, {
    dialect,
    host,
    port,
    logging: false,
    pool: { max: 10 },
    dialectOptions: DIALECTS[dialect].dialectOptions(host),
  });

async function createDatabase(config) {
  const { adminDatabase, createOptions } = DIALECTS[config.dialect];
  const admin = connect(config, adminDatabase);
  try {
    await admin.getQueryInterface().createDatabase(config.database, createOptions);
  } finally {
    await admin.close();
  }
}

export async function createSqlStore(config) {
  let sequelize = connect(config, config.database);
  try {
    try {
      await sequelize.authenticate();
    } catch (err) {
      if (err.original?.code !== DIALECTS[config.dialect].missingDatabase) throw err;
      await sequelize.close();
      await createDatabase(config);
      sequelize = connect(config, config.database);
    }
    const models = defineModels(sequelize);
    await sequelize.sync(); // creates missing tables; never changes existing ones
    return buildStore(models);
  } catch (err) {
    await sequelize.close().catch(() => {});
    throw err;
  }
}

// Every query of the app lives here
function buildStore({ Item }) {
  return {
    listItems: () => Item.findAll({ order: [['id', 'DESC']], raw: true }),
    createItem: async (values) => (await Item.create(values)).get({ plain: true }),
    deleteItem: async (id) => (await Item.destroy({ where: { id } })) > 0,
  };
}
```

#### `server/src/store/index.js`

```js
import '../env.js';
import { createSqlStore, DIALECTS } from './sql.js';

// DB_CONNECTION_URL is ours; DATABASE_URL is the name Hostinger's "Add to app" button uses
const name = process.env.DB_CONNECTION_URL ? 'DB_CONNECTION_URL' : 'DATABASE_URL';

function readConfig() {
  const value = process.env[name];
  // Never print the value: it contains the password
  if (!value || !URL.canParse(value)) {
    throw new Error(`${name} is missing or not valid. Use mysql://user:password@host:3306/database`);
  }
  const url = new URL(value);
  const decode = (s) => {
    try { return decodeURIComponent(s); } catch { return s; }
  };
  const dialect = url.protocol.replace(':', '').replace('postgresql', 'postgres');
  if (!Object.hasOwn(DIALECTS, dialect)) throw new Error(`Unknown database type "${dialect}"`);
  return {
    dialect,
    host: url.hostname,
    port: Number(url.port || DIALECTS[dialect].port),
    user: decode(url.username),
    password: decode(url.password),
    database: decode(url.pathname.slice(1)),
  };
}

const config = readConfig();
let store = null;
let lastError = null;

export const getStore = () => store;
export const storeStatus = () => ({ connected: Boolean(store), error: store ? null : lastError });

// Keeps trying, so the app recovers by itself when the database comes back
export async function initStore(retryMs = 5000) {
  while (!store) {
    try {
      store = await createSqlStore(config);
      console.log(`[db] Connected to ${config.dialect}, database "${config.database}"`);
    } catch (err) {
      lastError = err.original?.code || err.message;
      console.error(`[db] Cannot connect (${lastError}). Retrying in ${retryMs / 1000}s...`);
      await new Promise((r) => setTimeout(r, retryMs));
    }
  }
}
```

#### `server/src/routes/items.js`

```js
import { Router } from 'express';
import { getStore } from '../store/index.js';
import { HttpError, parseId, parseItem } from '../validate.js';

const router = Router();
// Express 4 doesn't catch errors in async handlers by itself
const handle = (fn) => (req, res, next) => fn(req, res).catch(next);

router.get('/', handle(async (req, res) => {
  res.json(await getStore().listItems());
}));

router.post('/', handle(async (req, res) => {
  res.status(201).json(await getStore().createItem(parseItem(req.body)));
}));

router.delete('/:id', handle(async (req, res) => {
  if (!(await getStore().deleteItem(parseId(req.params.id)))) throw new HttpError(404, 'Item not found');
  res.status(204).end();
}));

export default router;
```

#### `server/src/index.js`

The order matters: gate, body parser, health check, database check, API routes, static files, errors.

```js
import { isProduction } from './env.js'; // first, so settings are loaded before the other modules read them
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import express from 'express';
import { passwordGate } from './auth.js';
import { initStore, storeStatus } from './store/index.js';
import itemsRouter from './routes/items.js';

const app = express();
if (isProduction) app.set('trust proxy', 1); // Hostinger's web server passes on the visitor's address

const { APP_USER = 'admin', APP_PASSWORD } = process.env;
if (APP_PASSWORD) app.use(passwordGate(APP_USER, APP_PASSWORD));
else if (isProduction) console.warn('[auth] APP_PASSWORD is not set: anyone with the address can change the data.');

app.use(express.json());
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

app.get('/api/health', (req, res) => res.json({ ok: true, db: storeStatus() }));

// Everything below needs the database
app.use('/api', (req, res, next) => {
  if (storeStatus().connected) return next();
  res.status(503).json({ error: 'Database not connected. Check the database settings.' });
});

app.use('/api/items', itemsRouter);

// Live, this server also delivers the built React app. In development Vite does that.
if (isProduction) {
  const dist = join(import.meta.dirname, '..', '..', 'client', 'dist');
  if (!existsSync(join(dist, 'index.html'))) console.error('[web] client/dist is missing. Run "npm run build" first.');
  app.use(express.static(dist));
}

app.use((req, res) => res.status(404).json({ error: 'Not found' }));
// Express recognises an error handler by its four parameters
app.use((err, req, res, next) => {
  if (!err.status) console.error(err);
  res.status(err.status || 500).json({ error: err.status ? err.message : 'Internal server error' });
});

// No top-level await: Hostinger loads the app with require(), which doesn't support it
const port = process.env.PORT || 5000; // Hostinger assigns PORT
Promise.race([initStore(), new Promise((r) => setTimeout(r, 5000))]).then(() => {
  app.listen(port, () => console.log(`[api] Listening on port ${port}`));
});
```

### Frontend

#### `client/package.json`

```json
{
  "name": "my-app-client",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "react": "^19.0.0",
    "react-dom": "^19.0.0"
  },
  "devDependencies": {
    "@vitejs/plugin-react": "^5.0.0",
    "vite": "^7.0.0"
  }
}
```

#### `client/vite.config.js`

```js
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    open: true,
    proxy: {
      '/api': 'http://localhost:5000',
    },
  },
});
```

#### `client/index.html`

```html
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <title>My App</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.jsx"></script>
  </body>
</html>
```

#### `client/src/main.jsx`

```jsx
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);
```

#### `client/src/api.js`

```js
async function request(path, options = {}) {
  const res = await fetch(`/api${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export const api = {
  listItems: () => request('/items'),
  createItem: (item) => request('/items', { method: 'POST', body: item }),
  deleteItem: (id) => request(`/items/${id}`, { method: 'DELETE' }),
};
```

#### `client/src/App.jsx`

```jsx
import { useEffect, useState } from 'react';
import { api } from './api.js';

export default function App() {
  const [items, setItems] = useState([]);
  const [name, setName] = useState('');
  const [error, setError] = useState('');

  // Runs an action, reloads the list and shows any error
  async function run(action) {
    try {
      await action?.();
      setItems(await api.listItems());
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    run();
  }, []);

  function add(e) {
    e.preventDefault();
    run(async () => {
      await api.createItem({ name });
      setName('');
    });
  }

  return (
    <main>
      <h1>My App</h1>
      {error && <p role="alert">{error}</p>}
      <form onSubmit={add}>
        <input required maxLength={120} aria-label="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <button>Add</button>
      </form>
      <ul>
        {items.map((item) => (
          <li key={item.id}>
            {item.name} <button onClick={() => run(() => api.deleteItem(item.id))}>Delete</button>
          </li>
        ))}
      </ul>
    </main>
  );
}
```

## 5. Commands and settings

| Command | What it does |
| --- | --- |
| `npm start` | Local development: installs what is missing and runs both servers with auto-reload |
| `npm run build` | Installs the frontend and builds it into `client/dist` |
| `npm run start:prod` | Runs the live version on your computer (after `npm run build`) |

| Setting | Local (`server/.env`) | Live (Hostinger) |
| --- | --- | --- |
| `NODE_ENV` | leave out | `production` |
| `PORT` | `5000` | leave out, Hostinger sets it |
| `DB_CONNECTION_URL` | your own MySQL | your Hostinger MySQL |
| `APP_USER`, `APP_PASSWORD` | optional | recommended until the app has its own login |

Settings made in Hostinger always win over a `.env` file. After changing one there, redeploy.

To run two projects at the same time locally, give the second one other ports: `PORT` in `server/.env`, and both `port` and the proxy address in `client/vite.config.js`. (`scripts/start.js` prints the default addresses; change them there too.)

## 6. Deploy to Hostinger

### Create the database

1. In hPanel, open **Databases** and create a MySQL database and user. Note the name, user and password.
2. Build the URL: `mysql://USER:PASSWORD@127.0.0.1:3306/DATABASE`, with special characters in the password encoded.

`127.0.0.1` means "the same machine", so this URL works only on Hostinger. Your local `.env` needs the URL of your own MySQL.

### Create the app

**Websites → Add Website → Push your code, we host it**, then choose the GitHub repository:

| Setting | Value |
| --- | --- |
| Framework preset | Express |
| Branch | `main` |
| Root directory | `/` (leave empty) |
| Node.js version | 22 or 24 |
| Package manager | npm |
| Build command | `build` |
| Entry file | `scripts/start.js` |

Add the environment variables from section 5 and deploy. The tables are created on the first start. hPanel's wording can change, so look for the closest match.

### Check it

- `https://your-domain/api/health` shows `"connected":true` (after the login prompt, if `APP_PASSWORD` is set)
- The page loads, and saved data is still there after a reload

## 7. Rules that keep it working

**Hostinger**
- **No top-level `await`** in `scripts/` or `server/src/`. Hostinger loads the entry file with `require()`, which then fails with `ERR_REQUIRE_ASYNC_MODULE`. Use `.then()` or an async function. Running the file directly with `node` does *not* reveal this problem.
- Always listen on `process.env.PORT`.
- Keep nothing important in memory or in files, such as logins or uploads. The app can be stopped, restarted or redeployed at any time. Use the database.

**Database**
- `sequelize.sync()` creates missing tables but never changes existing ones. A new column on an existing table needs a migration: check with `describeTable`, then `addColumn` on startup. See `addMissingColumns` in the reference project's `server/src/store/sql.js` (section 8).
- MySQL returns `DECIMAL` values as text. Convert money with `Number()` before sending it.
- Put changes that belong together in one `sequelize.transaction(...)`.
- Local and live databases are separate. Pushing code never copies data.
- Back up the live database before risky changes.

**Security**
- Never commit `.env`. If a password ever gets into Git, change it; deleting the file is not enough, because the history keeps it.
- Check permissions on the **server**. Hiding a button in React protects nothing.
- Check every input in `validate.js`, and don't send internal error details to the browser.

**Phones**
- Use at least 16px text in form fields, or iPhones zoom in. Make buttons about 40px tall, and test at 375px width.

## 8. Optional parts to reuse

These files are in the reference project, **not** in a new one. Find it here:

- On this computer: `C:\Users\USER\Desktop\demo-rental-management`
- On GitHub: https://github.com/Sakif-Al-Faruque/rental-management

Only read from it, never change it. Copy the code and adapt it to the new app's data. Never copy its `server/.env`.

| Feature | Files |
| --- | --- |
| Admin and staff accounts, login sessions, login attempt limit | `server/src/auth.js`, `server/src/routes/auth.js`, `server/src/routes/staff.js`, `User` and `Session` in `models.js`, the users part of `sql.js`, `parseUser`, `parseLogin` and `parsePhoto` in `validate.js` |
| Login and registration pages | `client/src/pages/{Auth,Login,Register,Staff}Page.jsx`, `client/src/components/{UserFields,UserMenu,PasswordModal}.jsx` |
| Staff see only their own rows | `own()` in `server/src/store/sql.js` |
| Activity log | `server/src/store/activity.js`, `server/src/reads.js`, `server/src/routes/activity.js`, `client/src/components/ActivityList.jsx`, `client/src/pages/ActivityPage.jsx` |
| Demo data without a database | `server/src/store/memory.js`, `DB_MODE` in `server/src/store/index.js` |
| Phone layout, tables shown as cards | the "Phones and touch screens" part of `client/src/styles.css` |

With accounts that work like the reference project's, the **first person to open the live site can become the admin**. Set `APP_PASSWORD` before the first deployment, register, then remove it.

## 9. Troubleshooting

| Problem | Likely cause and fix |
| --- | --- |
| `ERR_REQUIRE_ASYNC_MODULE` | Top-level `await` somewhere in `scripts/` or `server/src/`. Remove it. |
| `ECONNREFUSED` | MySQL isn't running, or the host or port is wrong. |
| `ER_ACCESS_DENIED_ERROR` | Wrong user or password, or special characters in the password aren't encoded. |
| `DB_CONNECTION_URL is missing or not valid` | The setting is missing in `.env` or Hostinger, or misspelled. |
| `client/dist is missing` | The build didn't run. Check that the build command is `build`. |
| `vite` not found during the build | `--include=dev` is missing from the `build` script. |
| `Unknown column ...` | A column was added to a model, but the table already existed. Add a migration. |
| Port already in use | Another project is running. Stop it or use other ports. |
| Works locally, not live | Compare the environment variables, then read the runtime log in hPanel. |
| Live site shows the old version | Check that the deployment finished, then reload with `Ctrl+F5`. |
