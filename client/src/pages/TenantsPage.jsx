import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { LOCATION_LABEL, money } from '../utils.js';
import LocationToggle from '../components/LocationToggle.jsx';
import TenantForm from '../components/TenantForm.jsx';
import { TenantFiles } from '../components/TenantFields.jsx';
import { LogModal } from '../components/ActivityList.jsx';

const STATUS_FILTERS = [
  ['all', 'All'],
  ['current', 'Current'],
  ['past', 'Archived'],
];

// Everyone who has rented a property. Tenants are added and archived in the property's form on the Rent page.
export default function TenantsPage({ user, location, setLocation }) {
  const [tenants, setTenants] = useState(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null);
  const [logOf, setLogOf] = useState(null);

  const load = useCallback(
    () =>
      api.listTenants().then(
        (rows) => {
          setTenants(rows);
          setError('');
        },
        (e) => setError(e.message)
      ),
    []
  );
  useEffect(() => {
    load();
  }, [load]);

  async function save(values) {
    await api.updateTenant(editing.id, values);
    setEditing(null);
    load();
  }

  const q = search.trim().toLowerCase();
  const visible = (tenants ?? []).filter(
    (t) =>
      (!location || t.property_location === location) &&
      (status === 'all' || (status === 'past') === Boolean(t.left_on)) &&
      (!q || [t.name, t.phone, t.nid, t.passport, t.company_name, t.company_type, t.property_name, t.property_code].some((v) => v?.toLowerCase().includes(q)))
  );

  return (
    <>
      <header className="page-header">
        <div>
          <h1>Tenants</h1>
          <p className="muted">Everyone who has rented from you, now and in the past</p>
        </div>
        <a className="btn" href="#rent">
          ‹ Back to Rent
        </a>
      </header>

      {error && <div className="banner error">{error}</div>}

      <section className="panel">
        <div className="toolbar">
          <div className="segmented">
            {STATUS_FILTERS.map(([value, label]) => (
              <button key={value} className={status === value ? 'active' : ''} aria-pressed={status === value} onClick={() => setStatus(value)}>
                {label}
              </button>
            ))}
          </div>
          <LocationToggle value={location} onChange={setLocation} />
          <input
            className="search"
            type="search"
            placeholder="Search name, phone, NID, passport, company or property…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {!tenants ? (
          <p className="empty">{error ? 'The tenants could not be loaded.' : 'Loading…'}</p>
        ) : (
          <div className="table-wrap">
            <table className="table compact stack tenants">
              <thead>
                <tr>
                  <th>Tenant</th>
                  <th>Property</th>
                  <th>NID / Passport</th>
                  <th>Family / Company</th>
                  <th>Onboarded</th>
                  <th>Archived</th>
                  <th className="num">Advance</th>
                  <th>Status</th>
                  <th className="num">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.length === 0 && (
                  <tr className="empty-row">
                    <td colSpan={99}>{tenants.length ? 'No tenants match the filters.' : 'No tenants yet. Edit a property on the Rent page and switch it to Occupied.'}</td>
                  </tr>
                )}
                {visible.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <div className="strong">{t.name}</div>
                      <div className="muted small">{t.phone}</div>
                    </td>
                    <td data-label="Property">
                      <div>{t.property_name}</div>
                      <div className="muted small">{LOCATION_LABEL[t.property_location]}</div>
                      {t.property_code && <div className="code">{t.property_code}</div>}
                    </td>
                    <td data-label="NID / Passport">
                      {t.nid && <div>{t.nid}</div>}
                      {t.passport && <div>{t.passport}</div>}
                      {!t.nid && !t.passport && '—'}
                      <TenantFiles tenant={t} />
                    </td>
                    {t.property_type === 'shop' ? (
                      <td data-label="Company">
                        {t.company_name || (!t.company_type && '—')}
                        {t.company_type && <div className="muted small">{t.company_type}</div>}
                      </td>
                    ) : (
                      <td data-label="Family">{t.family_members ?? '—'}</td>
                    )}
                    <td className="nowrap" data-label="Onboarded">{t.onboarded_on ?? '—'}</td>
                    <td className="nowrap" data-label="Archived">{t.left_on ?? <span className="muted">—</span>}</td>
                    <td className="num" data-label="Advance">{t.advance_rent == null ? '—' : money(t.advance_rent)}</td>
                    <td data-label="Status">
                      <span className={`badge ${t.left_on ? 'vacant' : 'current'}`}>{t.left_on ? 'Archived' : 'Current'}</span>
                    </td>
                    <td className="num actions">
                      <button className="link" onClick={() => setEditing(t)}>
                        Edit
                      </button>
                      {user.role === 'admin' && (
                        <button className="link" onClick={() => setLogOf(t)}>
                          Log
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editing && <TenantForm tenant={editing} onSave={save} onClose={() => setEditing(null)} />}
      {logOf && <LogModal type="tenant" id={logOf.id} name={logOf.name} onClose={() => setLogOf(null)} />}
    </>
  );
}
