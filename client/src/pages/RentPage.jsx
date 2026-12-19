import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api.js';
import { money, ordinal, rentStatus, STATUS_LABEL } from '../utils.js';
import PropertyForm from '../components/PropertyForm.jsx';
import PaymentForm from '../components/PaymentForm.jsx';
import HistoryModal from '../components/HistoryModal.jsx';
import PeriodBar from '../components/PeriodBar.jsx';
import { LogModal } from '../components/ActivityList.jsx';

const TYPE_FILTERS = [
  ['all', 'All'],
  ['apartment', 'Apartments'],
  ['shop', 'Shops'],
];

export default function RentPage({ user, focusId, month, setMonth }) {
  const isAdmin = user.role === 'admin'; // staff see only their own rows and can't delete; the server enforces both
  const [properties, setProperties] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null); // property object, or {} for new
  const [paying, setPaying] = useState(null);
  const [history, setHistory] = useState(null);
  const [logOf, setLogOf] = useState(null);

  const load = useCallback(async () => {
    try {
      setProperties(await api.listProperties(month));
      setError('');
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    load();
  }, [load]);

  // Opened from the dashboard: show that property's row
  const focusRow = useRef(null);
  useEffect(() => {
    if (!loading) focusRow.current?.scrollIntoView({ block: 'center' });
  }, [loading, focusId]);

  const rows = useMemo(
    () => properties.map((p) => ({ ...p, status: rentStatus(p, month) })),
    [properties, month]
  );

  const summary = useMemo(() => {
    const s = { total: rows.length, apartments: 0, shops: 0, occupied: 0, expected: 0, collected: 0, outstanding: 0, overdue: 0 };
    for (const p of rows) {
      p.type === 'apartment' ? s.apartments++ : s.shops++;
      s.collected += p.paid_amount;
      if (p.status === 'vacant') continue;
      s.occupied++;
      s.expected += p.monthly_rent;
      s.outstanding += Math.max(0, p.monthly_rent - p.paid_amount);
      if (p.status === 'overdue') s.overdue++;
    }
    return s;
  }, [rows]);

  const visible = rows.filter((p) => {
    if (typeFilter !== 'all' && p.type !== typeFilter) return false;
    if (statusFilter === 'unpaid' && !['due', 'overdue', 'partial'].includes(p.status)) return false;
    if (statusFilter !== 'all' && statusFilter !== 'unpaid' && p.status !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    if (q && ![p.name, p.address, p.tenant_name, p.tenant_phone].some((v) => v?.toLowerCase().includes(q))) return false;
    return true;
  });

  const collectedPct = summary.expected ? Math.min(100, Math.round((summary.collected / summary.expected) * 100)) : 0;

  async function saveProperty(data) {
    if (editing?.id) await api.updateProperty(editing.id, data);
    else await api.createProperty(data);
    setEditing(null);
    load();
  }

  async function savePayment(data) {
    await api.createPayment(data);
    setPaying(null);
    load();
  }

  async function removeProperty(p) {
    if (!confirm(`Delete ${p.name}? Its payment history will also be deleted.`)) return;
    try {
      await api.deleteProperty(p.id);
      load();
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <>
      <header className="page-header">
        <div>
          <h1>Rent collection</h1>
          <p className="muted">Who has paid, who owes, and how much is outstanding</p>
        </div>
        <button className="btn btn-primary" onClick={() => setEditing({})}>
          + Add property
        </button>
      </header>

      {error && <div className="banner error">{error}</div>}

      <PeriodBar value={month} onChange={setMonth} />

      <section className="cards">
        <div className="card">
          <span className="card-label">Properties</span>
          <span className="card-value">{summary.total}</span>
          <span className="card-sub">
            {summary.apartments} apartments · {summary.shops} shops
          </span>
        </div>
        <div className="card">
          <span className="card-label">Occupied</span>
          <span className="card-value">
            {summary.occupied}
            <small> / {summary.total}</small>
          </span>
          <span className="card-sub">{summary.total - summary.occupied} vacant</span>
        </div>
        <div className="card">
          <span className="card-label">Collected</span>
          <span className="card-value good">{money(summary.collected)}</span>
          <div className="progress" title={`${collectedPct}% of expected`}>
            <div style={{ width: `${collectedPct}%` }} />
          </div>
          <span className="card-sub">
            {collectedPct}% of {money(summary.expected)} expected
          </span>
        </div>
        <div className="card">
          <span className="card-label">Outstanding</span>
          <span className={`card-value ${summary.outstanding ? 'bad' : ''}`}>{money(summary.outstanding)}</span>
          <span className="card-sub">{summary.overdue} overdue</span>
        </div>
      </section>

      <section className="panel">
        <div className="toolbar">
          <div className="segmented">
            {TYPE_FILTERS.map(([value, label]) => (
              <button key={value} className={typeFilter === value ? 'active' : ''} onClick={() => setTypeFilter(value)}>
                {label}
              </button>
            ))}
          </div>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">All statuses</option>
            <option value="unpaid">Not fully paid</option>
            <option value="paid">Paid</option>
            <option value="partial">Partial</option>
            <option value="overdue">Overdue</option>
            <option value="due">Due</option>
            <option value="vacant">Vacant</option>
          </select>
          <input
            className="search"
            type="search"
            placeholder="Search property or tenant…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {loading ? (
          <p className="empty">Loading…</p>
        ) : visible.length === 0 ? (
          <p className="empty">
            {properties.length === 0 ? isAdmin ? 'No properties yet. Add your first apartment or shop.' : 'No properties yet. You see only the properties you add yourself.' : 'No properties match the filters.'}
          </p>
        ) : (
          <div className="table-wrap">
            <table className="table stack">
              <thead>
                <tr>
                  <th>Property</th>
                  <th>Tenant</th>
                  <th className="num">Rent</th>
                  <th className="num">Paid</th>
                  <th>Status</th>
                  <th className="num">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((p) => (
                  <tr key={p.id} ref={p.id === focusId ? focusRow : null} className={p.id === focusId ? 'selected' : ''}>
                    <td>
                      <div className="prop">
                        <span className={`type-icon ${p.type}`} title={p.type}>
                          {p.type === 'apartment' ? '🏠' : '🏪'}
                        </span>
                        <div>
                          <div className="strong">{p.name}</div>
                          <div className="muted small">{p.address}</div>
                        </div>
                      </div>
                    </td>
                    <td data-label="Tenant">
                      {p.tenant_name ? (
                        <>
                          <div>{p.tenant_name}</div>
                          <div className="muted small">{p.tenant_phone}</div>
                        </>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td className="num" data-label="Rent">
                      <div>{money(p.monthly_rent)}</div>
                      <div className="muted small">due {ordinal(p.due_day)}</div>
                    </td>
                    <td className="num" data-label="Paid">
                      <div>{money(p.paid_amount)}</div>
                      {p.last_paid_on && <div className="muted small">{p.last_paid_on}</div>}
                    </td>
                    <td data-label="Status">
                      <span className={`badge ${p.status}`}>{STATUS_LABEL[p.status]}</span>
                      {p.status === 'partial' && (
                        <div className="muted small">{money(p.monthly_rent - p.paid_amount)} left</div>
                      )}
                    </td>
                    <td className="num actions">
                      {p.tenant_name && p.status !== 'paid' && (
                        <button className="btn btn-small btn-primary" onClick={() => setPaying(p)}>
                          Collect
                        </button>
                      )}
                      <button className="link" onClick={() => setHistory(p)}>
                        History
                      </button>
                      <button className="link" onClick={() => setEditing(p)}>
                        Edit
                      </button>
                      {isAdmin && (
                        <>
                          <button className="link" onClick={() => setLogOf(p)}>
                            Log
                          </button>
                          <button className="link danger" onClick={() => removeProperty(p)}>
                            Delete
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editing && <PropertyForm property={editing.id ? editing : null} onSave={saveProperty} onClose={() => setEditing(null)} />}
      {paying && <PaymentForm property={paying} month={month} onSave={savePayment} onClose={() => setPaying(null)} />}
      {history && <HistoryModal isAdmin={isAdmin} property={history} onClose={() => setHistory(null)} onChanged={load} />}
      {logOf && <LogModal type="property" id={logOf.id} name={logOf.name} onClose={() => setLogOf(null)} />}
    </>
  );
}
