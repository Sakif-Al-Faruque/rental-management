import { useState } from 'react';
import { api } from '../api.js';
import UserFields, { EMPTY_USER } from '../components/UserFields.jsx';

// The form is only shown while there is no admin; the server refuses a second one
export default function RegisterPage({ adminExists, onLogin, onAdminExists }) {
  const [form, setForm] = useState(EMPTY_USER);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      onLogin(await api.register(form));
    } catch (err) {
      const status = await api.authStatus().catch(() => null);
      if (status?.adminExists) return onAdminExists();
      setError(err.message);
      setBusy(false);
    }
  }

  if (adminExists) {
    return (
      <>
        <h1>Registration is closed</h1>
        <p className="muted">
          The admin is already registered, and there can be only one. If that is you, use the Login tab. Staff accounts are
          created by the admin.
        </p>
      </>
    );
  }

  return (
    <>
      <h1>Register the admin</h1>
      <p className="muted">There can be only one admin. The admin creates the staff accounts.</p>
      <form className="form" onSubmit={submit}>
        <UserFields form={form} setForm={setForm} />
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="btn btn-primary" disabled={busy}>
          {busy ? 'Registering…' : 'Register'}
        </button>
      </form>
    </>
  );
}
