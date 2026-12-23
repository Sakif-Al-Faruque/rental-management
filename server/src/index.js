import { isProduction } from './env.js'; // first, so settings are loaded before the other modules read them
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import express from 'express';
import { passwordGate, requireAdmin, requireUser } from './auth.js';
import { getStore, initStore, storeStatus } from './store/index.js';
import authRouter from './routes/auth.js';
import activityRouter from './routes/activity.js';
import dataRouter from './routes/data.js';
import staffRouter from './routes/staff.js';
import propertiesRouter from './routes/properties.js';
import tenantsRouter from './routes/tenants.js';
import paymentsRouter from './routes/payments.js';
import expensesRouter from './routes/expenses.js';
import reportsRouter from './routes/reports.js';

const app = express();
if (isProduction) app.set('trust proxy', 1); // Hostinger's web server passes on the visitor's address
const { APP_USER = 'admin', APP_PASSWORD } = process.env;
if (APP_PASSWORD) app.use(passwordGate(APP_USER, APP_PASSWORD));

// Requests with a picture of a document are larger, so these routes read their own body, after the login check
const smallBody = express.json();
const largeBody = express.json({ limit: '7mb' });
const hasPictures = /^\/api\/(properties|tenants|expenses|data)(\/|$)/i;
app.use((req, res, next) => (hasPictures.test(req.path) ? next() : smallBody(req, res, next)));

// Private data must not stay in the browser's cache after logging out
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

app.get('/api/health', (req, res) => {
  res.json({ ok: true, db: storeStatus() });
});

// Everything below needs a data store
app.use('/api', (req, res, next) => {
  const status = storeStatus();
  if (!status.connected) {
    return res.status(503).json({ error: `Database not connected (${status.error || 'connecting'}). Check the database settings.` });
  }
  next();
});
app.use('/api/auth', authRouter);

// Everything below needs a login
app.use('/api', requireUser);
app.use('/api/staff', requireAdmin, staffRouter); // admin only
app.use('/api/activity', requireAdmin, activityRouter); // admin only
app.use('/api/data', requireAdmin, express.json({ limit: '50mb' }), dataRouter); // admin only: a whole data file
app.use('/api/properties', largeBody, propertiesRouter);
app.use('/api/tenants', largeBody, tenantsRouter);
app.use('/api/payments', paymentsRouter);
app.use('/api/expenses', largeBody, expensesRouter);
app.use('/api/reports', requireAdmin, reportsRouter); // admin only: staff see only Rent and Expenses

// Live, this server also delivers the built React app. In development Vite does that.
if (isProduction) {
  const dist = join(import.meta.dirname, '..', '..', 'client', 'dist');
  if (!existsSync(join(dist, 'index.html'))) console.error('[web] client/dist is missing. Run "npm run build" first.');
  app.use(express.static(dist));
}

app.use((req, res) => res.status(404).json({ error: 'Not found' }));
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (!err.status) console.error(err);
  res.status(err.status || 500).json({ error: err.status ? err.message : 'Internal server error' });
});

// Give the database a moment to connect, so the first visitor doesn't see a "not connected" message.
// If it takes longer, start anyway; the page shows the problem and keeps retrying.
// (No top-level await: Hostinger loads the app with require(), which doesn't support it.)
const port = process.env.PORT || 5000; // Hostinger assigns PORT
const ready = initStore().then(async () => {
  if (isProduction && !(await getStore().hasAdmin())) {
    console.warn('[auth] No admin yet. Register now: the first person to open the site can become the admin.');
  }
}).catch((err) => console.error(err));
Promise.race([ready, new Promise((r) => setTimeout(r, 5000))]).then(() => {
  app.listen(port, () => console.log(`[api] Listening on port ${port}`));
});
