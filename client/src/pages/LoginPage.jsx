import { useState } from 'react';
import { api } from '../api.js';
import { PasswordInput } from '../components/UserFields.jsx';

// One login page for both the admin and staff; the account decides the role
export default function LoginPage({ adminExists, notice, onLogin }) {
  const [form, setForm] = useState({ login: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      onLogin(await api.login(form));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <>
      <h1>Log in</h1>
      <p className="muted">For the admin and staff</p>
      {notice && <div className="banner info">{notice}</div>}
      <form className="form" onSubmit={submit}>
        <label>
          Username or email
          <input
            required
            autoFocus
            value={form.login}
            onChange={(e) => setForm({ ...form, login: e.target.value })}
            autoComplete="username"
            autoCapitalize="none"
          />
        </label>
        <label>
          Password
          <PasswordInput value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="btn btn-primary" disabled={busy}>
          {busy ? 'Logging in…' : 'Log in'}
        </button>
      </form>
      <p className="muted small auth-note">
        {adminExists ? 'Staff: ask your admin for an account.' : 'There is no account yet. Register the admin first.'}
      </p>
    </>
  );
}
