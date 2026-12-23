import { useState } from 'react';
import { api } from '../api.js';
import DangerAction from '../components/DangerAction.jsx';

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

// The Settings page. The admin can export all data to a JSON file, and import such a file to replace all data.
export default function SettingsPage({ user }) {
  const isAdmin = user.role === 'admin';
  const [file, setFile] = useState(null); // { name, data, check: { exported_at, counts } } once a file is chosen and checked
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  async function choose(e) {
    const picked = e.target.files[0];
    e.target.value = '';
    setFile(null);
    setSure(false);
    setError('');
    if (!picked) return;
    setBusy(true);
    try {
      let data;
      try {
        data = JSON.parse(await picked.text());
      } catch {
        throw new Error('This is not a JSON file.');
      }
      setFile({ name: picked.name, data, check: await api.checkData(data) });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function importFile() {
    setBusy(true);
    setError('');
    try {
      await api.importData(file.data);
      setDone(true);
      setTimeout(() => window.location.reload(), 1500); // every page loads the new data
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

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
        <section className="panel settings-panel">
          <h3>Data ingestion</h3>
          {!isAdmin ? (
            <p className="muted small">Only the admin can export or import data.</p>
          ) : done ? (
            <p className="form-ok" role="status">Data imported. Loading it…</p>
          ) : (
            <>
              <div className="settings-row">
                <div>
                  <div className="strong">Export data</div>
                  <p className="hint small">
                    Everything in one compact JSON file: properties, tenants, rent, expenses, categories, petty cash, staff accounts and the log.
                    Uploaded pictures and PDFs are not in it.
                  </p>
                </div>
                <a className="btn" href="/api/data/export" download>
                  Export
                </a>
              </div>
              <div className="settings-row import-row">
                <div>
                  <div className="strong">Import data</div>
                  <p className="hint small">Fills the app again from an exported file. Everything now in the app is replaced, except your own admin account.</p>
                </div>
                <label className={`btn ${busy ? 'disabled' : ''}`}>
                  {busy && !file ? 'Checking…' : 'Choose file'}
                  <input type="file" accept=".json,application/json" hidden disabled={busy} onChange={choose} />
                </label>
              </div>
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
              {file && (
                <div className="import-check">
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
                  <label className="check-row">
                    <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} disabled={busy} />
                    <span>I understand that all data now in the app is replaced by this file. Pictures and PDFs of changed or removed records are deleted.</span>
                  </label>
                  <div className="form-actions">
                    <button type="button" className="btn" onClick={() => setFile(null)} disabled={busy}>
                      Cancel
                    </button>
                    <button type="button" className="btn btn-danger" onClick={importFile} disabled={!sure || busy}>
                      {busy ? 'Importing…' : 'Replace all data'}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
          {error && <p className="form-error" role="alert">{error}</p>}
        </section>
      </div>
    </>
  );
}
