import { useState } from 'react';
import LoginPage from './LoginPage.jsx';
import RegisterPage from './RegisterPage.jsx';

const TABS = [
  ['login', 'Login'],
  ['register', 'Registration'],
];

// Shown to everyone who is not logged in. Without an admin nobody can log in yet, so registration opens first.
export default function AuthPage({ adminExists, notice, onLogin, onAdminExists }) {
  const [tab, setTab] = useState(adminExists ? 'login' : 'register');

  return (
    <section className="auth-card">
      <div className="segmented auth-tabs">
        {TABS.map(([value, label]) => (
          <button key={value} className={tab === value ? 'active' : ''} aria-pressed={tab === value} onClick={() => setTab(value)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'login' ? (
        <LoginPage adminExists={adminExists} notice={notice} onLogin={onLogin} />
      ) : (
        <RegisterPage adminExists={adminExists} onLogin={onLogin} onAdminExists={onAdminExists} />
      )}
    </section>
  );
}
