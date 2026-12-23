import { useEffect, useState } from 'react';
import { api } from './api.js';
import { currentMonth } from './utils.js';
import Footer from './components/Footer.jsx';
import Logo, { APP_NAME } from './components/Logo.jsx';
import UserMenu from './components/UserMenu.jsx';
import Cover from './components/Cover.jsx';
import AuthPage from './pages/AuthPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import StaffPage from './pages/StaffPage.jsx';
import ActivityPage from './pages/ActivityPage.jsx';
import RentPage from './pages/RentPage.jsx';
import TenantsPage from './pages/TenantsPage.jsx';
import ExpensesPage from './pages/ExpensesPage.jsx';
import PnlPage from './pages/PnlPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';

// A page with a parent is opened from that page instead of the top menu.
// The first page a user may open is where they start: the dashboard for the admin, Rent for staff
const PAGES = [
  { id: 'dashboard', label: 'Dashboard', icon: '🧭', adminOnly: true },
  { id: 'rent', label: 'Rent', icon: '💰' },
  // Staff see only Rent and Expenses
  { id: 'tenants', label: 'Tenants', parent: 'rent', adminOnly: true },
  { id: 'expenses', label: 'Expenses', icon: '🧾' },
  { id: 'pnl', label: 'Profit & Loss', icon: '📈', adminOnly: true },
  { id: 'staff', label: 'Staff', icon: '👥', adminOnly: true },
  { id: 'log', label: 'Log', adminOnly: true, inMenu: false }, // opened from the profile menu
  { id: 'settings', label: 'Settings', adminOnly: true, inMenu: false }, // opened from the profile menu
];

// The page lives in the URL hash (#rent, #expenses) so refresh and back/forward work
const readHash = () => window.location.hash.replace('#', '');

export default function App() {
  const [hash, setHash] = useState(readHash);
  const [month, setMonth] = useState(currentMonth()); // shared, so switching pages keeps the month
  const [location, setLocation] = useState(''); // shared by Rent, Tenants and Expenses; empty = every location
  const [db, setDb] = useState(null); // { connected, mode, error } from /api/health
  const [apiDown, setApiDown] = useState(false);
  const [auth, setAuth] = useState(null); // { user, adminExists } from /api/auth/status
  const [notice, setNotice] = useState('');
  const [covered, setCovered] = useState(true); // the dashboard's cover; back after logging in or reloading
  const [focusId, setFocusId] = useState(null); // property opened from the dashboard, highlighted on the Rent page

  const user = auth?.user;
  // Pages this user may open. The server enforces the same rules.
  const pages = user ? PAGES.filter((p) => !p.adminOnly || user.role === 'admin') : [];
  const page = pages.some((p) => p.id === hash) ? hash : pages[0]?.id;
  const menuPage = pages.find((p) => p.id === page)?.parent ?? page; // the menu item to highlight
  const showCover = Boolean(db?.connected && page === 'dashboard' && covered);

  useEffect(() => {
    const onHash = () => {
      setHash(readHash());
      if (readHash() !== 'rent') setFocusId(null);
      if (!['rent', 'tenants', 'expenses'].includes(readHash())) setLocation('');
    };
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
        if (health.db.connected) {
          const status = await api.authStatus();
          if (cancelled) return;
          setAuth(status);
        }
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

  useEffect(() => {
    const onLoggedOut = () => {
      setNotice('Please log in again.');
      api.authStatus().then(setAuth, () => setAuth({ user: null, adminExists: true }));
    };
    window.addEventListener('logged-out', onLoggedOut);
    return () => window.removeEventListener('logged-out', onLoggedOut);
  }, []);

  function onLogin(loggedIn) {
    setNotice('');
    setCovered(true);
    setAuth({ user: loggedIn, adminExists: true });
  }

  function openRent(property) {
    setMonth(currentMonth()); // the dashboard is about this month
    setFocusId(property.id);
    window.location.hash = 'rent';
  }

  // Someone else registered while this registration page was open
  function onAdminExists() {
    setNotice('An admin is already registered. Please log in.');
    setAuth({ user: null, adminExists: true });
  }

  async function logout() {
    try {
      await api.logout();
      window.location.hash = 'login';
      setNotice('');
      setAuth({ user: null, adminExists: true });
    } catch {
      alert('Could not log out. Check your connection and try again.');
    }
  }

  return (
    <>
      {showCover && <Cover user={user} onOpen={() => setCovered(false)} />}
      {/* inert: the page behind the cover can't be clicked or reached with the keyboard */}
      <div className="shell" inert={showCover}>
        <nav className="navbar">
          <div className="navbar-inner">
            <a className="brand" href={`#${pages[0]?.id ?? 'login'}`}>
              <Logo /> {APP_NAME}
            </a>
            {user && (
              <div className="nav-links">
                {pages.filter((p) => !p.parent && p.inMenu !== false).map((p) => (
                  <a key={p.id} href={`#${p.id}`} className={menuPage === p.id ? 'active' : ''} aria-current={page === p.id ? 'page' : undefined}>
                    <span aria-hidden="true">{p.icon}</span> {p.label}
                  </a>
                ))}
              </div>
            )}
            {db?.mode === 'demo' && <span className="nav-pill" title="Changes are not saved">Demo data</span>}
            {user && <UserMenu user={user} onLogout={logout} />}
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
          ) : !user ? (
            // The key starts it again on the right tab when an admin turns out to exist
            <AuthPage
              key={String(auth.adminExists)}
              adminExists={auth.adminExists}
              notice={notice}
              onLogin={onLogin}
              onAdminExists={onAdminExists}
            />
          ) : page === 'dashboard' ? (
            <DashboardPage user={user} covered={covered} onCover={() => setCovered(true)} onOpenRent={openRent} />
          ) : page === 'staff' ? (
            <StaffPage />
          ) : page === 'log' ? (
            <ActivityPage />
          ) : page === 'rent' ? (
            <RentPage user={user} focusId={focusId} month={month} setMonth={setMonth} location={location} setLocation={setLocation} />
          ) : page === 'tenants' ? (
            <TenantsPage user={user} location={location} setLocation={setLocation} />
          ) : page === 'settings' ? (
            <SettingsPage user={user} onUser={(u) => setAuth((a) => ({ ...a, user: u }))} />
          ) : page === 'expenses' ? (
            <ExpensesPage user={user} month={month} setMonth={setMonth} location={location} setLocation={setLocation} />
          ) : (
            <PnlPage month={month} setMonth={setMonth} />
          )}
        </main>

        <Footer pages={pages} page={page} db={db} />
      </div>
    </>
  );
}
