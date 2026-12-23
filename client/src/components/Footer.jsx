import Logo, { APP_NAME } from './Logo.jsx';

export default function Footer({ pages, page, db }) {
  const year = new Date().getFullYear(); // always the current year, nothing to update by hand
  const connected = db?.mode === 'database';
  const status = connected ? `Connected to ${db.database}` : db?.mode === 'demo' ? 'Demo data (not saved)' : 'Not connected';

  return (
    <footer className="footer">
      <div className="footer-inner">
        <div className="footer-top">
          <div>
            <div className="footer-brand">
              <Logo size={22} /> {APP_NAME}
            </div>
            <p>Rent, expenses and profit for your apartments and shops.</p>
          </div>
          <nav className="footer-links" aria-label="Footer">
            {pages.map((p) => (
              <a
                key={p.id}
                href={`#${p.id}`}
                aria-current={page === p.id ? 'page' : undefined}
                onClick={() => window.scrollTo(0, 0)}
              >
                {p.label}
              </a>
            ))}
          </nav>
        </div>
        <div className="footer-bottom">
          <span>
            © {year} {APP_NAME}. All rights reserved.
          </span>
          <span className="footer-status">
            <span className={`status-dot ${connected ? 'on' : ''}`} aria-hidden="true" />
            {status}
          </span>
        </div>
      </div>
    </footer>
  );
}
