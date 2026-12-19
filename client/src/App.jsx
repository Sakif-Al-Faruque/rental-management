import { useEffect, useState } from 'react';
import { api } from './api.js';
import { currentMonth } from './utils.js';
import RentPage from './pages/RentPage.jsx';
import ExpensesPage from './pages/ExpensesPage.jsx';
import PnlPage from './pages/PnlPage.jsx';

const PAGES = [
  { id: 'rent', label: 'Rent', icon: '💰' },
  { id: 'expenses', label: 'Expenses', icon: '🧾' },
  { id: 'pnl', label: 'Profit & Loss', icon: '📈' },
];

// The page lives in the URL hash (#rent, #expenses) so refresh and back/forward work
const pageFromHash = () => {
  const id = window.location.hash.replace('#', '');
  return PAGES.some((p) => p.id === id) ? id : 'rent';
};

export default function App() {
  const [page, setPage] = useState(pageFromHash);
  const [month, setMonth] = useState(currentMonth()); // shared, so switching pages keeps the month
  const [db, setDb] = useState(null); // { connected, mode, error } from /api/health
  const [apiDown, setApiDown] = useState(false);

  useEffect(() => {
    const onHash = () => setPage(pageFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Wait for the API and the data store; retry until both are ready
  useEffect(() => {
    let timer;
    let cancelled = false;
    const check = async () => {
      try {
        const health = await api.health();
        if (cancelled) return;
        setApiDown(false);
        setDb(health.db);
        if (!health.db.connected) timer = setTimeout(check, 4000);
      } catch {
        if (cancelled) return;
        setApiDown(true);
        timer = setTimeout(check, 4000);
      }
    };
    check();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  return (
    <>
      <nav className="navbar">
        <div className="navbar-inner">
          <a className="brand" href="#rent">
            🏢 Rental Manager
          </a>
          <div className="nav-links">
            {PAGES.map((p) => (
              <a key={p.id} href={`#${p.id}`} className={page === p.id ? 'active' : ''} aria-current={page === p.id ? 'page' : undefined}>
                <span aria-hidden="true">{p.icon}</span> {p.label}
              </a>
            ))}
          </div>
          {db?.mode === 'demo' && <span className="nav-pill" title="Changes are not saved">Demo data</span>}
        </div>
      </nav>

      <main className="app">
        {apiDown && <div className="banner error">Cannot reach the API server. Retrying…</div>}
        {db && !db.connected && (
          <div className="banner warn">
            <strong>Database not connected</strong> ({db.error || 'connecting'}). Make sure {db.database} is running and the
            database settings are correct. Retrying automatically…
          </div>
        )}
        {db?.mode === 'demo' && (
          <div className="banner info">
            <strong>Demo mode:</strong> showing sample data because {db.database} is not connected. Changes are kept in memory
            and reset when the server restarts. Set up the database in <code>server/.env</code> to save data.
          </div>
        )}

        {!db?.connected ? (
          <p className="empty">{apiDown || db ? 'Waiting for the server…' : 'Loading…'}</p>
        ) : page === 'rent' ? (
          <RentPage month={month} setMonth={setMonth} />
        ) : page === 'expenses' ? (
          <ExpensesPage month={month} setMonth={setMonth} />
        ) : (
          <PnlPage month={month} setMonth={setMonth} />
        )}
      </main>

      <footer className="footer">
        <div className="footer-inner">
          <span>🏢 Rental Manager</span>
          <span className="muted">
            {db?.mode === 'demo' ? 'Demo data (not saved)' : db?.mode === 'database' ? `Connected to ${db.database}` : 'Not connected'}
          </span>
        </div>
      </footer>
    </>
  );
}
