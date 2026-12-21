import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api.js';
import { collectorName, dateAndTime, LOCATION_LABEL, METHOD_LABEL, money, monthsDue, ordinal, payMonth, rentStatus, STATUS_LABEL } from '../utils.js';
import PropertyForm from '../components/PropertyForm.jsx';
import PaymentForm from '../components/PaymentForm.jsx';
import BulkPaymentForm, { BULK_STEPS } from '../components/BulkPaymentForm.jsx';
import Pagination from '../components/Pagination.jsx';
import HistoryModal from '../components/HistoryModal.jsx';
import PeriodBar from '../components/PeriodBar.jsx';
import LocationToggle from '../components/LocationToggle.jsx';
import { LogModal } from '../components/ActivityList.jsx';

const PAGE_SIZE = 50;
const STATUS_FILTERS = [
  ['all', 'All statuses', () => true],
  ['collected', 'Collected', (p) => p.status === 'paid'],
  ['pending', 'Pending', (p) => p.pending_amount > 0],
  ['received', 'Received', (p) => p.status === 'received'],
  ['due', 'Due', (p) => p.due_amount > 0], // also overdue and partially collected
  ['vacant', 'Vacant', (p) => !p.tenant_name],
  ['occupied', 'Occupied', (p) => Boolean(p.tenant_name)],
];
const TYPE_FILTERS = [
  ['all', 'All'],
  ['apartment', 'Apartments'],
  ['shop', 'Shops'],
];

// Who collected, sent or received a month's rent, with the time, the method and the note below the name
function StepCell({ label, steps }) {
  return (
    <td className="collector" data-label={label}>
      {steps.map((s, i) => (
        <div key={i} className="step">
          <div className={s.by ? 'strong' : 'muted'}>{collectorName(s.by)}</div>
          <div className="muted small">{dateAndTime(s.on, s.at)}</div>
          <div className="muted small">{METHOD_LABEL[s.method] ?? s.method}</div>
          {s.note && <div className="muted small">{s.note}</div>}
        </div>
      ))}
      {!steps.length && <span className="muted">—</span>}
    </td>
  );
}

export default function RentPage({ user, focusId, month, setMonth, location, setLocation }) {
  const isAdmin = user.role === 'admin'; // staff see only their own rows and can't delete; the server enforces both
  const [properties, setProperties] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null); // property object, or {} for new
  const [paying, setPaying] = useState(null);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState(() => new Set()); // property ids
  const [bulkStep, setBulkStep] = useState(null); // the window for all selected rows: a key of BULK_STEPS
  const [history, setHistory] = useState(null);
  const [logOf, setLogOf] = useState(null);

  const load = useCallback(async () => {
    try {
      const [list, cash] = await Promise.all([api.listProperties(month), isAdmin ? api.pettyCash(month) : null]);
      setProperties(list);
      setPettyCash(cash?.petty_cash ?? null);
      setError('');
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [month, isAdmin]);

  useEffect(() => {
    load();
  }, [load]);

  // The location applies to the whole page, like the month does: both the totals and the list
  // The admin's petty cash comes out of the rent received. It is one amount for all locations.
  const [pettyCash, setPettyCash] = useState(null); // null: never set
  const received = properties.reduce((s, p) => s + p.received_amount, 0);
  const receivedLeft = Math.round((received - (pettyCash ?? 0)) * 100) / 100;
  const rows = useMemo(
    () => properties.filter((p) => !location || p.location === location).map((p) => ({ ...p, status: rentStatus(p, month) })),
    [properties, month, location]
  );
  const unplaced = properties.filter((p) => !p.location).length;

  const summary = useMemo(() => {
    const s = { total: rows.length, apartments: 0, shops: 0, occupied: 0, expected: 0, collected: 0, outstanding: 0, overdue: 0, tenants: 0, current: 0 };
    for (const p of rows) {
      p.type === 'apartment' ? s.apartments++ : s.shops++;
      s.collected += p.paid_amount;
      s.tenants += p.tenant_count;
      if (p.tenant) s.current++;
      if (p.status === 'vacant') continue;
      s.occupied++;
      s.expected += p.monthly_rent;
      s.outstanding += p.due_amount;
      if (p.status === 'overdue') s.overdue++;
    }
    return s;
  }, [rows]);

  const visible = rows.filter((p) => {
    if (typeFilter !== 'all' && p.type !== typeFilter) return false;
    if (!STATUS_FILTERS.find(([value]) => value === statusFilter)[2](p)) return false;
    const q = search.trim().toLowerCase();
    if (q && ![p.name, p.code, p.address, p.tenant_name, p.tenant_phone].some((v) => v?.toLowerCase().includes(q))) return false;
    return true;
  });

  // Rows can be selected on every page. A selected row that the filters hide is left alone.
  const chosen = visible.filter((p) => selected.has(p.id));
  const allChosen = chosen.length === visible.length;
  // What can be done with them, each step with the rows it applies to. Only the admin receives.
  const steps = Object.keys(BULK_STEPS)
    .filter((step) => step !== 'receive' || isAdmin)
    .map((step) => ({ step, rows: chosen.filter((p) => BULK_STEPS[step].amount(p) > 0) }))
    .filter(({ rows }) => rows.length);
  const bulk = steps.find(({ step }) => step === bulkStep);
  const toggle = (id) => {
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    setSelected(next);
  };

  const lastPage = Math.max(0, Math.ceil(visible.length / PAGE_SIZE) - 1);
  const shownPage = Math.min(page, lastPage);
  const pageRows = visible.slice(shownPage * PAGE_SIZE, (shownPage + 1) * PAGE_SIZE);
  const tableTop = useRef(null);
  useEffect(() => setPage(0), [typeFilter, statusFilter, search, location]);
  useEffect(() => setSelected(new Set()), [month]);
  function turnPage(n) {
    setPage(n);
    tableTop.current.scrollIntoView({ block: 'start' });
  }

  // Opened from the dashboard: turn to that property's page, then show its row
  const focusRow = useRef(null);
  const scrollToFocus = useRef(false);
  useEffect(() => {
    const index = loading ? -1 : visible.findIndex((p) => p.id === focusId);
    if (index < 0) return;
    setPage(Math.floor(index / PAGE_SIZE));
    scrollToFocus.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, focusId]);
  useEffect(() => {
    if (!scrollToFocus.current || !focusRow.current) return;
    scrollToFocus.current = false;
    focusRow.current.scrollIntoView({ block: 'center' });
  });

  const collectedPct = summary.expected ? Math.min(100, Math.round((summary.collected / summary.expected) * 100)) : 0;

  async function saveProperty(data) {
    if (editing?.id) await api.updateProperty(editing.id, data);
    else await api.createProperty(data);
    await load(); // first, so opening the form again never shows old values
    setEditing(null);
  }

  async function savePayment(data) {
    await api.createPayment(data);
    await load();
    setPaying(null);
  }

  async function saveSelected(data) {
    const save = { collect: api.createPayments, send: api.sendPayments, receive: api.receivePayments }[bulkStep];
    try {
      await save(data);
    } catch (e) {
      await load(); // the amounts on screen were out of date
      setError(e.message); // on the page too, as the window closes when nothing is left to do
      throw e;
    }
    await load();
    setSelected(new Set());
    setBulkStep(null);
  }

  async function removeProperty(p) {
    if (!confirm(`Delete ${p.name}? Its collection history, expenses and tenant records will also be deleted.`)) return;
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

      <PeriodBar value={month} onChange={setMonth}>
        <LocationToggle value={location} onChange={setLocation} />
      </PeriodBar>
      {location && unplaced > 0 && (
        <p className="muted small">
          {unplaced} {unplaced === 1 ? 'property has' : 'properties have'} no location yet. Click {LOCATION_LABEL[location]} again to show every property, then use Edit to set it.
        </p>
      )}

      <section className="cards rent-cards">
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
        {isAdmin && (
          <div className="card">
            <span className="card-label">Received</span>
            <span className={`card-value ${receivedLeft < 0 ? 'bad' : ''}`}>{money(receivedLeft)}</span>
            <span className="card-sub">
              {pettyCash !== null ? `${money(received)} received − ${money(pettyCash)} petty cash` : `${money(received)} received, no petty cash set`}
              {location && ' · all locations'}
            </span>
          </div>
        )}
        <div className="card">
          <span className="card-label">Outstanding</span>
          <span className={`card-value ${summary.outstanding ? 'bad' : ''}`}>{money(summary.outstanding)}</span>
          <span className="card-sub">{summary.overdue} overdue</span>
        </div>
        <a className="card card-link" href="#tenants" onClick={() => window.scrollTo(0, 0)}>
          <span className="card-label">Tenants onboarded</span>
          <span className="card-value">{summary.tenants}</span>
          <span className="card-sub">
            {summary.current} current · {summary.tenants - summary.current} past
          </span>
          <span className="card-more">See the list ›</span>
        </a>
      </section>

      <section className="panel rent-panel" ref={tableTop}>
        <div className="toolbar">
          <div className="segmented">
            {TYPE_FILTERS.map(([value, label]) => (
              <button key={value} className={typeFilter === value ? 'active' : ''} onClick={() => setTypeFilter(value)}>
                {label}
              </button>
            ))}
          </div>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            {STATUS_FILTERS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <input
            className="search"
            type="search"
            placeholder="Search property, ID or tenant…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {visible.length > 0 && (
          <div className="select-bar">
            <label>
              <input
                type="checkbox"
                checked={allChosen}
                ref={(box) => {
                  if (box) box.indeterminate = chosen.length > 0 && !allChosen;
                }}
                onChange={() => setSelected(new Set(allChosen ? [] : visible.map((p) => p.id)))}
              />
              Select all
            </label>
            <span className="muted small" role="status" title="Selected / shown">
              {chosen.length}/{visible.length}
            </span>
            {steps.length > 0 && (
              <div className="select-actions">
                {steps.map(({ step, rows: applies }) => (
                  <button key={step} className={`btn btn-small ${BULK_STEPS[step].style}`} onClick={() => setBulkStep(step)}>
                    {BULK_STEPS[step].button} · {money(applies.reduce((s, p) => s + BULK_STEPS[step].amount(p), 0))}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {loading ? (
          <p className="empty">Loading…</p>
        ) : visible.length === 0 ? (
          <p className="empty">
            {properties.length === 0 ? isAdmin ? 'No properties yet. Add your first apartment or shop.' : 'No properties yet. You see only the properties you add yourself.' : 'No properties match the filters.'}
          </p>
        ) : (
          <div className="table-wrap">
            <table className="table stack rent-table">
              <thead>
                <tr>
                  <th>Property</th>
                  <th>Tenant</th>
                  <th className="num">Rent</th>
                  <th className="num">Due rent</th>
                  <th className="num">Collected</th>
                  <th>Collected by</th>
                  <th>Sent by</th>
                  <th>Received by</th>
                  <th>Status</th>
                  <th className="num">Actions</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((p) => (
                  <tr key={p.id} ref={p.id === focusId ? focusRow : null} className={p.id === focusId ? 'selected' : ''}>
                    <td>
                      <div className="prop">
                        <label className="row-check">
                          <input
                            type="checkbox"
                            aria-label={`Select ${p.name}`}
                            checked={selected.has(p.id)}
                            onChange={() => toggle(p.id)}
                          />
                        </label>
                        <span className={`type-icon ${p.type}`} title={p.type}>
                          {p.type === 'apartment' ? '🏠' : '🏪'}
                        </span>
                        <div>
                          <div className="strong">{p.name}</div>
                          <div className="muted small">{[LOCATION_LABEL[p.location], p.address].filter(Boolean).join(' · ')}</div>
                          {p.code && <div className="code">{p.code}</div>}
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
                    <td className={`num ${p.due_amount ? 'strong neg' : ''}`} data-label="Due rent">
                      {money(p.due_amount)}
                    </td>
                    <td className="num" data-label="Collected">
                      <div>{money(p.paid_amount)}</div>
                      {p.last_paid_on && <div className="muted small">{p.last_paid_on}</div>}
                    </td>
                    <StepCell label="Collected by" steps={p.collections} />
                    <StepCell label="Sent by" steps={p.sendings} />
                    <StepCell label="Received by" steps={p.receipts} />
                    <td data-label="Status">
                      <span className={`badge ${p.status}`}>{STATUS_LABEL[p.status]}</span>
                      {p.status === 'partial' && (
                        <div className="muted small">{money(p.due_amount)} left</div>
                      )}
                      {p.status === 'overdue' && <div className="small neg nowrap">{monthsDue(p.due_months)}</div>}
                      {p.pending_amount > 0 && p.status !== 'pending' && <div className="muted small">{money(p.pending_amount)} pending</div>}
                      {p.received_amount > 0 && p.status !== 'received' && <div className="muted small">{money(p.received_amount)} received</div>}
                    </td>
                    <td className="num actions">
                      {p.tenant_name && !['paid', 'pending', 'received'].includes(p.status) && (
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
        <Pagination page={shownPage} pageSize={PAGE_SIZE} total={visible.length} onChange={turnPage} />
      </section>

      {editing && <PropertyForm property={editing.id ? editing : null} onSave={saveProperty} onClose={() => setEditing(null)} onTenantChanged={load} />}
      {paying && <PaymentForm property={paying} month={month} onSave={savePayment} onClose={() => setPaying(null)} />}
      {bulk && (
        <BulkPaymentForm
          step={bulkStep}
          properties={bulk.rows}
          month={bulkStep === 'collect' ? payMonth(month) : month}
          onSave={saveSelected}
          onClose={() => setBulkStep(null)}
        />
      )}
      {history && <HistoryModal isAdmin={isAdmin} property={history} onClose={() => setHistory(null)} onChanged={load} />}
      {logOf && <LogModal type="property" id={logOf.id} name={logOf.name} onClose={() => setLogOf(null)} />}
    </>
  );
}
