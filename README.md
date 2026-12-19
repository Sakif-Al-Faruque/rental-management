# Rental Manager

Manage rent for your apartments and shops: track tenants, record payments and expenses, and see profit & loss by month and year.

Pages (top nav): **Rent** · **Expenses** · **Profit & Loss**

- **Backend:** Node.js + Express (`server/`, port 5000)
- **Frontend:** React + Vite (`client/`, port 5173)
- **Database:** MySQL or PostgreSQL through the Sequelize ORM (database and tables are created automatically)

## Requirements

- Node.js 22.12 or newer
- A running MySQL 8.x or PostgreSQL server

## Install and start (one command)

```bash
npm start
```

This will:

1. create `server/.env` from `server/.env.example` (first run only),
2. install dependencies (first run, or when a `package.json` changes),
3. start the API and the React app together, and open http://localhost:5173.

If your database user has a password, edit `server/.env` and set `DB_PASSWORD`. The server restarts by itself when you save the file.

Sample data (10 properties, 24 months of rent payments and expenses) is added to an empty database; set `SEED_SAMPLE_DATA=false` to start blank.

**No database yet?** With `DB_MODE=auto` (the default), if the database can't be reached at startup the app runs in demo mode with the same sample data held in memory. A banner shows on the page, and changes are lost when the server restarts. Use `DB_MODE=database` to require the database, or `DB_MODE=memory` to always use demo data.

## Put it live on Hostinger from GitHub

Push the project to a GitHub repository, then in hPanel choose **Websites → Add Website → Push your code, we host it** and pick the repository. Use these settings:

| Setting | Value |
| --- | --- |
| Framework preset | Express |
| Root directory | `/` (leave empty) |
| Node.js version | 22 or 24 |
| Package manager | npm |
| Build command | `build` |
| Entry file | `scripts/start.js` |

Environment variables:

| Key | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `APP_USER`, `APP_PASSWORD` | The login for the whole site. **Without `APP_PASSWORD`, anyone with the address can see and change everything.** |
| `DATABASE_URL` | Added by Hostinger: website dashboard → **Databases → Hostinger MySQL → Create → Add to app** |

The app creates its tables in that database. Live, it starts empty (set `SEED_SAMPLE_DATA=true` to add the sample data) and never falls back to demo mode. Every push to the connected branch deploys again.

To try the live version on your computer: `npm run build`, then `npm run start:prod`, and open http://localhost:5000.

## API

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/health` | API and database status |
| GET | `/api/properties?month=YYYY-MM` | Properties with amount paid for the month |
| POST | `/api/properties` | Add a property |
| PUT | `/api/properties/:id` | Update a property |
| DELETE | `/api/properties/:id` | Delete a property and its payments |
| GET | `/api/properties/:id/payments` | Payment history |
| POST | `/api/payments` | Record a payment |
| DELETE | `/api/payments/:id` | Delete a payment |
| GET | `/api/expenses?period=YYYY-MM` or `YYYY` | Expenses for a month or year |
| GET | `/api/expenses/summary?period=…` | Rent collected vs. expenses per property |
| POST | `/api/expenses` | Add an expense (`property_id: null` = whole building) |
| PUT | `/api/expenses/:id` | Update an expense |
| DELETE | `/api/expenses/:id` | Delete an expense |
| GET | `/api/reports/pnl?year=YYYY` | Monthly P&L for the year and the previous year, plus yearly totals |

## Switching between MySQL and PostgreSQL

Change these in `server/.env` (plus `DB_PASSWORD`) and save:

| | MySQL | PostgreSQL |
| --- | --- | --- |
| `DB_DIALECT` | `mysql` | `postgres` |
| `DB_PORT` | `3306` | `5432` |
| `DB_USER` | `root` | `postgres` |

Both drivers are already installed. Switching starts with a new database: existing records are not copied across.

The tables are defined in `server/src/store/models.js`. On startup missing tables are created, but existing tables are never altered, so later changes to a model need a migration.

## Configuration

- Currency symbol: `client/src/utils.js` (`CURRENCY_SYMBOL`).
- Login: `APP_USER` (default `admin`) and `APP_PASSWORD` in `server/.env` or the hosting settings. No password means no login.
- Ports: `PORT` in `server/.env`; client port and API proxy in `client/vite.config.js`.
