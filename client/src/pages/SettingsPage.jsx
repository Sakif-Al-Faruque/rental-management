import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import DangerAction from '../components/DangerAction.jsx';
import Modal from '../components/Modal.jsx';
import { PasswordInput } from '../components/UserFields.jsx';

const TABLE_NAMES = {
  properties: 'Properties',
  tenants: 'Tenants',
  payments: 'Rent payments',
  rent_charges: 'Monthly rent records',
  expenses: 'Expenses',
  expense_categories: 'Added categories',
  petty_cash: 'Petty cash months',
  users: 'Staff accounts',
  activity_log: 'Log entries',
};
const when = (iso) => (iso ? new Date(iso).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) : 'an unknown time');

const sizeOf = (bytes) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

// A bar that creeps toward 90% while the server works; finish() fills it
function useCreep() {
  const [progress, setProgress] = useState(0);
  const timer = useRef(null);
  useEffect(() => () => clearInterval(timer.current), []);
  return {
    progress,
    setProgress,
    start(to = 90) {
      clearInterval(timer.current);
      timer.current = setInterval(() => setProgress((p) => Math.min(to, p + Math.max(0.5, (to - p) / 10))), 120);
    },
    stop() {
      clearInterval(timer.current);
    },
  };
}

function ProgressBox({ progress, tone = 'info', note = 'please keep this page open' }) {
  return (
    <div className="work-progress">
      <div className={`progress big ${tone}`} role="progressbar" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}>
        <div style={{ width: `${progress}%` }} />
      </div>
      <p className="muted small">
        {Math.round(progress)}% · {note}
      </p>
    </div>
  );
}

// Export: the file downloads inside a window with a progress bar, then the window says where it went
function ExportRow() {
  const [step, setStep] = useState(null); // null | 'working' | 'done' | 'error'
  const [info, setInfo] = useState(null); // { name, size } or { error }
  const bar = useCreep();

  async function run() {
    setStep('working');
    setInfo(null);
    bar.setProgress(0);
    bar.start(40); // the server gathers the data
    try {
      const res = await fetch('/api/data/export');
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Export failed (${res.status})`);
      bar.stop();
      const total = Number(res.headers.get('Content-Length')) || 0;
      const reader = res.body.getReader();
      const parts = [];
      let got = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        got += value.length;
        bar.setProgress((p) => Math.max(p, total ? 40 + (got / total) * 58 : Math.min(95, p + 2)));
      }
      const name = /filename="?([^";]+)"?/.exec(res.headers.get('Content-Disposition') || '')?.[1] || 'rental-data.json';
      const url = URL.createObjectURL(new Blob(parts, { type: 'application/json' }));
      const a = Object.assign(document.createElement('a'), { href: url, download: name });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      bar.setProgress(100);
      setInfo({ name, size: got });
      setTimeout(() => setStep('done'), 400);
    } catch (err) {
      bar.stop();
      setInfo({ error: err.message });
      setStep('error');
    }
  }

  return (
    <div className="settings-row">
      <div>
        <div className="strong">Export data</div>
        <p className="hint small">
          Everything in one compact JSON file: properties, tenants, rent, expenses, categories, petty cash, staff accounts and the log.
          Uploaded pictures and PDFs are not in it.
        </p>
      </div>
      <button type="button" className="btn" onClick={run}>
        Export
      </button>
      {step === 'working' && (
        <Modal title="Exporting data…" onClose={() => {}}>
          <ProgressBox progress={bar.progress} />
        </Modal>
      )}
      {step === 'done' && (
        <Modal title="Data exported" onClose={() => setStep(null)}>
          <div className="form">
            <p className="done-mark">✓</p>
            <p>
              <strong>{info.name}</strong> ({sizeOf(info.size)}) was saved to your Downloads folder. Keep it somewhere safe: it is your backup.
            </p>
            <div className="form-actions">
              <button type="button" className="btn btn-primary" autoFocus onClick={() => setStep(null)}>
                OK
              </button>
            </div>
          </div>
        </Modal>
      )}
      {step === 'error' && (
        <Modal title="Export failed" onClose={() => setStep(null)}>
          <div className="form">
            <p className="form-error" role="alert">{info.error}</p>
            <div className="form-actions">
              <button type="button" className="btn" onClick={() => setStep(null)}>
                Close
              </button>
              <button type="button" className="btn btn-primary" onClick={run}>
                Try again
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

// Import: choosing a file opens a window that checks it, shows what it holds, asks to confirm,
// then shows the import as a progress bar and says when it is done
function ImportRow() {
  const [step, setStep] = useState(null); // null | 'checking' | 'confirm' | 'working' | 'done'
  const [file, setFile] = useState(null); // { name, size, data, check: { exported_at, counts } }
  const [sure, setSure] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const bar = useCreep();

  async function choose(e) {
    const picked = e.target.files[0];
    e.target.value = '';
    if (!picked) return;
    setFile({ name: picked.name, size: picked.size });
    setSure(false);
    setPassword('');
    setError('');
    bar.setProgress(0);
    setStep('checking');
    bar.start();
    try {
      let data;
      try {
        data = JSON.parse(await picked.text());
      } catch {
        throw new Error('This is not a JSON file exported from the app.');
      }
      const check = await api.checkData(data);
      bar.stop();
      bar.setProgress(100);
      setFile({ name: picked.name, size: picked.size, data, check });
      setTimeout(() => setStep('confirm'), 300);
    } catch (err) {
      bar.stop();
      setError(err.message);
      setStep('confirm');
    }
  }

  async function importFile(e) {
    e.preventDefault();
    setError('');
    bar.setProgress(0);
    setStep('working');
    bar.start();
    try {
      await api.importData(file.data, password);
      bar.stop();
      bar.setProgress(100);
      setTimeout(() => setStep('done'), 500);
    } catch (err) {
      bar.stop();
      setError(err.message);
      setStep('confirm');
    }
  }

  const close = () => {
    setStep(null);
    setFile(null);
    setPassword('');
    setError('');
  };

  return (
    <div className="settings-row import-row">
      <div>
        <div className="strong">Import data</div>
        <p className="hint small">Fills the app again from an exported file. Everything now in the app is replaced, except your own admin account.</p>
      </div>
      <label className="btn">
        Choose file
        <input type="file" accept=".json,application/json" hidden onChange={choose} />
      </label>
      {step === 'checking' && (
        <Modal title="Checking the file…" onClose={() => {}}>
          <p className="small">
            <strong>{file.name}</strong> ({sizeOf(file.size)})
          </p>
          <ProgressBox progress={bar.progress} note="reading what the file holds" />
        </Modal>
      )}
      {step === 'confirm' && (
        <Modal title="Import data" onClose={close}>
          <form className="form" onSubmit={importFile}>
            {file?.check ? (
              <>
                <p className="small">
                  <strong>{file.name}</strong>, made on {when(file.check.exported_at)}, holds:
                </p>
                <ul className="import-counts">
                  {Object.entries(TABLE_NAMES).map(([key, label]) => (
                    <li key={key}>
                      <span>{label}</span>
                      <strong>{file.check.counts[key] ?? 0}</strong>
                    </li>
                  ))}
                </ul>
                <label className="check-row danger-note small">
                  <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />
                  <span>I understand that all data now in the app is replaced by this file. Pictures and PDFs of changed or removed records are deleted.</span>
                </label>
                <label>
                  Your admin password
                  <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
                </label>
              </>
            ) : (
              <p className="small">
                <strong>{file?.name}</strong> can't be imported.
              </p>
            )}
            {error && <p className="form-error" role="alert">{error}</p>}
            <div className="form-actions">
              <button type="button" className="btn" onClick={close}>
                Cancel
              </button>
              {file?.check && (
                <button type="submit" className="btn btn-danger" disabled={!sure || !password}>
                  Replace all data
                </button>
              )}
            </div>
          </form>
        </Modal>
      )}
      {step === 'working' && (
        <Modal title="Importing data…" onClose={() => {}}>
          <ProgressBox progress={bar.progress} />
        </Modal>
      )}
      {step === 'done' && (
        <Modal title="Data imported" onClose={() => window.location.reload()}>
          <div className="form">
            <p className="done-mark">✓</p>
            <p>All data was replaced with the data in {file.name}.</p>
            <div className="form-actions">
              <button type="button" className="btn btn-primary" autoFocus onClick={() => window.location.reload()}>
                OK
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

// The admin's own details. Saving needs the current password; a new password is optional.
function AdminInfo({ user, onUser }) {
  const start = () => ({ username: user.username, email: user.email, phone: user.phone ?? '', new_password: '', current_password: '' });
  const [form, setForm] = useState(start);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const set = (k) => (e) => {
    setForm({ ...form, [k]: e.target.value });
    setSaved('');
  };
  const changed = form.username !== user.username || form.email !== user.email || form.phone !== (user.phone ?? '') || form.new_password;

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const updated = await api.updateAccount(form);
      onUser(updated);
      setSaved(form.new_password ? 'Saved. Your password is changed and other devices are logged out.' : 'Saved.');
      setForm({ username: updated.username, email: updated.email, phone: updated.phone ?? '', new_password: '', current_password: '' });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel settings-panel">
      <h3>Admin information</h3>
      <p className="hint small">Change your username, email, phone number or password. You log in with the new username or email.</p>
      <form className="form admin-info" onSubmit={submit}>
        <div className="admin-info-grid">
          <label>
            Username
            <input required value={form.username} onChange={set('username')} minLength={3} maxLength={30} pattern="[A-Za-z0-9._\-]+" title="Letters, numbers, dots, dashes or underscores" autoComplete="username" autoCapitalize="none" />
          </label>
          <label>
            Email
            <input required type="email" value={form.email} onChange={set('email')} maxLength={190} autoComplete="email" />
          </label>
          <label>
            Phone number
            <input required type="tel" value={form.phone} onChange={set('phone')} maxLength={25} autoComplete="tel" />
          </label>
          <label>
            New password
            <PasswordInput isNew required={false} placeholder="Leave empty to keep it (8+ characters)" value={form.new_password} onChange={set('new_password')} />
          </label>
        </div>
        <div className="admin-info-confirm">
          <label>
            Current password
            <PasswordInput placeholder="Needed to save" value={form.current_password} onChange={set('current_password')} />
          </label>
          <div className="form-actions">
            <button type="button" className="btn" onClick={() => { setForm(start()); setError(''); }} disabled={busy || !changed}>
              Undo changes
            </button>
            <button className="btn btn-primary" disabled={busy || !changed}>
              {busy ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        {saved && <p className="form-ok" role="status">{saved}</p>}
      </form>
    </section>
  );
}

// The Settings page: the admin's own details, and the app's data (export, import, sample data, reset).
export default function SettingsPage({ user, onUser }) {
  const isAdmin = user.role === 'admin';
  return (
    <>
      <header className="page-header">
        <div>
          <h1>Settings</h1>
          <p className="muted">Your account and the app's data</p>
        </div>
      </header>
      <div className="settings">
        <section className="panel settings-panel">
          <h3>Account</h3>
          <p className="muted small">
            {user.username} · {isAdmin ? 'Admin' : 'Staff'} · {user.email}
          </p>
        </section>
        {isAdmin && <AdminInfo user={user} onUser={onUser} />}
        <section className="panel settings-panel">
          <h3>Data ingestion</h3>
          {!isAdmin ? (
            <p className="muted small">Only the admin can export or import data.</p>
          ) : (
            <>
              <ExportRow />
              <ImportRow />
              <DangerAction
                tone="caution"
                title="Load sample data"
                text="Replaces all data in the app with sample data: 100 properties in Dhaka and Ishwardi with tenants and 3 months of rent and expenses. This month's rent is still due and this month's expenses wait to be confirmed. Everything there now is deleted, also staff accounts and the log. Only your own admin account stays."
                button="Load sample data"
                verb="Loading sample data"
                run={api.loadSampleData}
                doneTitle="Sample data loaded"
                doneText="All data was replaced with the standard sample data."
              />
              <DangerAction
                tone="danger"
                title="Reset data"
                text="Deletes all data in the app: properties, tenants with their pictures and deeds, rent, expenses with their cash memos, categories, petty cash, staff accounts and the log. Only your own admin account stays. This can't be undone, so export the data first if you may need it."
                button="Delete all data"
                verb="Deleting all data"
                run={api.resetData}
                doneTitle="All data deleted"
                doneText="The app is empty now. Only your admin account is left."
              />
            </>
          )}
        </section>
      </div>
    </>
  );
}
