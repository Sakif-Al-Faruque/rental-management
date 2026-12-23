# Rent Management

Manage rent for your apartments and shops: track tenants, record payments and expenses, and see profit & loss by month and year.

Pages (top nav): **Dashboard** (admin only) · **Rent** · **Expenses** · **Profit & Loss** · **Staff** and **Log** (admin only)

## User roles

| | Admin | Staff |
| --- | --- | --- |
| How many | One | Unlimited |
| Created by | Registering, the first time the app is opened | The admin, on the Staff page |
| Needs | Username, email, phone number, password | The same, plus a photo under 10 KB |
| See and edit properties, payments, expenses | All | Only the ones they added |
| Add properties, payments, expenses | Yes | Yes; payments only for properties they added |
| Delete anything | Yes | No |
| Totals and Profit & Loss | Everything | Only their own records |
| Activity log | Yes | No |
| Create and delete staff accounts, set staff passwords | Yes | No |

- **First use:** open the app and register the admin. After that, registration is closed for good.
- **Logging in:** everyone uses the same login page, with a username or email. A login lasts 7 days.
- **Wrong password:** after 10 failed tries the account is blocked from that address for 15 minutes.
- **Staff forgot their password:** set a new one with **New password** on the Staff page. Don't delete and recreate the account: the new account would not own the old one's records.
- **Admin forgot the password:** in the database (phpMyAdmin on Hostinger), delete the row with role `admin` from the `users` table, then open the app and register again right away. Staff accounts and all other data stay.

### Dashboard

The admin starts here. A cover with the time, date and a sun or moon (by the time of day) appears after logging in or reloading; drag it up to open the dashboard (a click on the handle, scrolling down, or the up arrow also work). Below it, in this order: rent collected out of the total expected this month, profit & loss for this and the previous month and year, properties not rented yet, rent not fully paid this month, and the five biggest expenses of the month.

### Activity log

The admin sees who added, viewed, edited or deleted each record, with old and new values: press **Log** on a row (payments: **History → Log**), or open the **Log** page for everything, including deleted records. A property's log also lists every rent payment for it, with later edits and deletions. Repeat views by the same person within an hour are logged once. Totals and charts are not logged as views of single records. The log starts with this version, and entries stay after a staff account is deleted.

Records from before staff accounts existed have no owner, so only the admin sees them.

Page access is set by `adminOnly` in `client/src/App.jsx`, and enforced by `requireUser` and `requireAdmin` in `server/src/index.js`. Which rows a user can reach is decided by `own()` in `server/src/store/sql.js`.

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

Set the database connection in `server/.env`, encoding special characters in the password (`@` = `%40`, `#` = `%23`):

```
DB_CONNECTION_URL=mysql://root:your_password@127.0.0.1:3306/rental_management
```

 The server restarts by itself when you save the file.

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
| `APP_USER`, `APP_PASSWORD` | Optional extra password in front of the whole site. Useful until the admin is registered, because **the first person to open the site can become the admin**. Remove both afterwards, or staff will need this password too. |
| `DB_CONNECTION_URL` | `mysql://user:password@127.0.0.1:3306/database` with your Hostinger database details. If you use Hostinger's **Add to app** button instead, it sets `DATABASE_URL`, which also works. |

The app creates its tables in that database. Live, it starts empty (set `SEED_SAMPLE_DATA=true` to add the sample data) and never falls back to demo mode. Every push to the connected branch deploys again.

To try the live version on your computer: `npm run build`, then `npm run start:prod`, and open http://localhost:5000.

## API

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/health` | API and database status |
| GET | `/api/auth/status` | Current user, and whether an admin exists |
| POST | `/api/auth/register` | Register the admin (once) |
| POST | `/api/auth/login`, `/api/auth/logout` | Log in and out |
| GET, POST | `/api/staff` | List or create staff (admin only) |
| PUT | `/api/staff/:id/password` | Set a new staff password (admin only) |
| DELETE | `/api/staff/:id` | Delete a staff account (admin only) |
| GET | `/api/properties?month=YYYY-MM` | Properties with amount paid for the month |
| POST | `/api/properties` | Add a property |
| PUT | `/api/properties/:id` | Update a property |
| DELETE | `/api/properties/:id` | Delete a property with its payments and expenses (admin only) |
| GET | `/api/properties/:id/payments` | Payment history |
| POST | `/api/payments` | Record a payment |
| PUT | `/api/payments/:id` | Update a payment |
| DELETE | `/api/payments/:id` | Delete a payment (admin only) |
| GET | `/api/expenses?period=YYYY-MM` or `YYYY` | Expenses for a month or year |
| GET | `/api/expenses/summary?period=…` | Rent collected vs. expenses per property |
| POST | `/api/expenses` | Add an expense (`property_id: null` = whole building) |
| PUT | `/api/expenses/:id` | Update an expense |
| DELETE | `/api/expenses/:id` | Delete an expense (admin only) |
| GET | `/api/activity?type=&id=&user_id=&action=&before=` | Activity log (admin only) |
| GET | `/api/reports/pnl?year=YYYY` | Monthly P&L for the year and the previous year, plus yearly totals |

## Switching between MySQL and PostgreSQL

Change `DB_CONNECTION_URL` in `server/.env` and save:

- MySQL: `mysql://root:password@127.0.0.1:3306/rental_management`
- PostgreSQL: `postgres://postgres:password@127.0.0.1:5432/rental_management`

Both drivers are already installed. Switching starts with a new database: existing records are not copied across.

The tables are defined in `server/src/store/models.js`. On startup missing tables are created, and the `created_by` column is added to databases from before staff accounts existed. Nothing else in existing tables is altered, so later changes to a model need a migration.

## Configuration

- Currency symbol: `client/src/utils.js` (`CURRENCY_SYMBOL`).
- Extra site password: `APP_USER` (default `admin`) and `APP_PASSWORD` in `server/.env` or the hosting settings. Off when `APP_PASSWORD` is empty.
- Ports: `PORT` in `server/.env`; client port and API proxy in `client/vite.config.js`.
