import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { CATEGORY_LABEL, EXPENSE_CATEGORIES, money, monthLabel } from '../utils.js';
import PeriodBar from '../components/PeriodBar.jsx';
import ExpenseForm from '../components/ExpenseForm.jsx';
import { LogModal } from '../components/ActivityList.jsx';

const GENERAL = 'general'; // filter value for building-wide expenses

export default function ExpensesPage({ user, month, setMonth }) {
  const isAdmin = user.role === 'admin'; // staff see only their own rows and can't delete; the server enforces both
  const [yearMode, setYearMode] = useState(false);
  const period = yearMode ? month.slice(0, 4) : month;
  const [expenses, setExpenses] = useState([]);
  const [summary, setSummary] = useState({ properties: [], general_expenses: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [propertyFilter, setPropertyFilter] = useState('all'); // 'all' | GENERAL | property id
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null); // expense object, or {} for new
  const [logOf, setLogOf] = useState(null);

  const load = useCallback(async () => {
    try {
      const [list, sum] = await Promise.all([api.listExpenses(period), api.expenseSummary(period)]);
      setExpenses(list);
      setSummary(sum);
      setError('');
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    load();
  }, [load]);

  const totals = useMemo(() => {
    const t = { expenses: 0, rent: 0 };
    for (const p of summary.properties) {
      t.expenses += p.expenses;
      t.rent += p.rent_collected;
    }
    t.expenses += summary.general_expenses;
    t.net = t.rent - t.expenses;
    return t;
  }, [summary]);

  const byCategory = useMemo(() => {
    const m = new Map();
    for (const e of expenses) m.set(e.category, (m.get(e.category) || 0) + e.amount);
    return [...m].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount);
  }, [expenses]);
  const maxCategory = byCategory[0]?.amount || 1;

  const visible = expenses.filter((e) => {
    if (propertyFilter === GENERAL && e.property_id !== null) return false;
    if (propertyFilter !== 'all' && propertyFilter !== GENERAL && e.property_id !== propertyFilter) return false;
    if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
    const q = search.trim().toLowerCase();
    if (q && ![e.description, e.vendor, e.property_name].some((v) => v?.toLowerCase().includes(q))) return false;
    return true;
  });
  const visibleTotal = visible.reduce((s, e) => s + e.amount, 0);

  const toggleProperty = (value) => setPropertyFilter((cur) => (cur === value ? 'all' : value));
  const periodName = yearMode ? period : monthLabel(period);

  async function saveExpense(data) {
    if (editing?.id) await api.updateExpense(editing.id, data);
    else await api.createExpense(data);
    setEditing(null);
    load();
  }

  async function removeExpense(e) {
    if (!confirm(`Delete expense "${e.description}" (${money(e.amount)})?`)) return;
    try {
      await api.deleteExpense(e.id);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <>
      <header className="page-header">
        <div>
          <h1>Expenses</h1>
          <p className="muted">What each apartment and shop costs, against the rent it brings in</p>
        </div>
        <button className="btn btn-primary" onClick={() => setEditing({})}>
          + Add expense
        </button>
      </header>

      {error && <div className="banner error">{error}</div>}

      <PeriodBar value={month} onChange={setMonth} yearMode={yearMode} setYearMode={setYearMode} />

      <section className="cards">
        <div className="card">
          <span className="card-label">Total expenses</span>
          <span className="card-value">{money(totals.expenses)}</span>
          <span className="card-sub">{expenses.length} entries in {periodName}</span>
        </div>
        <div className="card">
          <span className="card-label">Rent collected</span>
          <span className="card-value">{money(totals.rent)}</span>
          <span className="card-sub">for {periodName}</span>
        </div>
        <div className="card">
          <span className="card-label">Net income</span>
          <span className={`card-value ${totals.net >= 0 ? 'good' : 'bad'}`}>{money(totals.net)}</span>
          <span className="card-sub">rent collected − expenses</span>
        </div>
        <div className="card">
          <span className="card-label">Biggest cost</span>
          <span className="card-value">{byCategory[0] ? CATEGORY_LABEL[byCategory[0].category] : '—'}</span>
          <span className="card-sub">
            {byCategory[0]
              ? `${money(byCategory[0].amount)} · ${Math.round((byCategory[0].amount / (totals.expenses || 1)) * 100)}% of expenses`
              : 'No expenses'}
          </span>
        </div>
      </section>

      <section className="split">
        <div className="panel">
          <div className="panel-title">
            <h3>By property</h3>
            <span className="muted small">Click a row to filter the list</span>
          </div>
          <div className="table-wrap">
            <table className="table compact">
              <thead>
                <tr>
                  <th>Property</th>
                  <th className="num">Rent collected</th>
                  <th className="num">Expenses</th>
                  <th className="num">Net</th>
                </tr>
              </thead>
              <tbody>
                {summary.properties.map((p) => {
                  const net = p.rent_collected - p.expenses;
                  return (
                    <tr
                      key={p.id}
                      className={`clickable ${propertyFilter === p.id ? 'selected' : ''}`}
                      onClick={() => toggleProperty(p.id)}
                    >
                      <td>
                        <span aria-hidden="true">{p.type === 'apartment' ? '🏠' : '🏪'}</span> {p.name}
                      </td>
                      <td className="num">{money(p.rent_collected)}</td>
                      <td className="num">{p.expenses ? money(p.expenses) : <span className="muted">—</span>}</td>
                      <td className={`num ${net < 0 ? 'neg' : ''}`}>{money(net)}</td>
                    </tr>
                  );
                })}
                <tr
                  className={`clickable ${propertyFilter === GENERAL ? 'selected' : ''}`}
                  onClick={() => toggleProperty(GENERAL)}
                >
                  <td>
                    <span aria-hidden="true">🏢</span> General / whole building
                  </td>
                  <td className="num muted">—</td>
                  <td className="num">{money(summary.general_expenses)}</td>
                  <td className={`num ${summary.general_expenses ? 'neg' : ''}`}>{money(-summary.general_expenses)}</td>
                </tr>
              </tbody>
              <tfoot>
                <tr>
                  <td>Total</td>
                  <td className="num">{money(totals.rent)}</td>
                  <td className="num">{money(totals.expenses)}</td>
                  <td className={`num ${totals.net < 0 ? 'neg' : ''}`}>{money(totals.net)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        <div className="panel">
          <div className="panel-title">
            <h3>By category</h3>
            <span className="muted small">Click a bar to filter</span>
          </div>
          {byCategory.length === 0 ? (
            <p className="empty">No expenses in {periodName}.</p>
          ) : (
            <ul className="bars">
              {byCategory.map(({ category, amount }) => {
                const pct = Math.round((amount / (totals.expenses || 1)) * 100);
                return (
                  <li key={category}>
                    <button
                      className={`bar-row ${categoryFilter === category ? 'selected' : ''}`}
                      onClick={() => setCategoryFilter((c) => (c === category ? 'all' : category))}
                      title={`${CATEGORY_LABEL[category]}: ${money(amount)} (${pct}% of expenses)`}
                    >
                      <span className="bar-label">{CATEGORY_LABEL[category]}</span>
                      <span className="bar-track">
                        <span className="bar-fill" style={{ width: `${(amount / maxCategory) * 100}%` }} />
                      </span>
                      <span className="bar-value">
                        {money(amount)} <span className="muted">· {pct}%</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      <section className="panel">
        <div className="toolbar">
          <select
            value={String(propertyFilter)}
            onChange={(e) => {
              const v = e.target.value;
              setPropertyFilter(v === 'all' || v === GENERAL ? v : Number(v));
            }}
          >
            <option value="all">All properties</option>
            <option value={GENERAL}>General / whole building</option>
            {summary.properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
            <option value="all">All categories</option>
            {EXPENSE_CATEGORIES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <input
            className="search"
            type="search"
            placeholder="Search description or vendor…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {(propertyFilter !== 'all' || categoryFilter !== 'all' || search) && (
            <button
              className="link"
              onClick={() => {
                setPropertyFilter('all');
                setCategoryFilter('all');
                setSearch('');
              }}
            >
              Clear filters
            </button>
          )}
        </div>

        {loading ? (
          <p className="empty">Loading…</p>
        ) : visible.length === 0 ? (
          <p className="empty">{expenses.length === 0 ? `No expenses recorded for ${periodName}.` : 'No expenses match the filters.'}</p>
        ) : (
          <div className="table-wrap">
            <table className="table stack">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Property</th>
                  <th>Category</th>
                  <th>Description</th>
                  <th className="num">Amount</th>
                  <th className="num">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((e) => (
                  <tr key={e.id}>
                    <td className="nowrap" data-label="Date">{e.spent_on}</td>
                    <td data-label="Property">{e.property_name ?? <span className="muted">General</span>}</td>
                    <td data-label="Category">
                      <span className="badge category">{CATEGORY_LABEL[e.category] || e.category}</span>
                    </td>
                    <td className="stack-title">
                      <div>{e.description}</div>
                      {e.vendor && <div className="muted small">{e.vendor}</div>}
                    </td>
                    <td className="num strong" data-label="Amount">{money(e.amount)}</td>
                    <td className="num actions">
                      <button className="link" onClick={() => setEditing(e)}>
                        Edit
                      </button>
                      {isAdmin && (
                        <>
                          <button className="link" onClick={() => setLogOf(e)}>
                            Log
                          </button>
                          <button className="link danger" onClick={() => removeExpense(e)}>
                            Delete
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan="4">
                    {visible.length} {visible.length === 1 ? 'expense' : 'expenses'}
                    {visible.length !== expenses.length && ` (filtered from ${expenses.length})`}
                  </td>
                  <td className="num">{money(visibleTotal)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      {logOf && <LogModal type="expense" id={logOf.id} name={logOf.description} onClose={() => setLogOf(null)} />}
      {editing && (
        <ExpenseForm
          expense={editing.id ? editing : null}
          properties={summary.properties}
          defaultPropertyId={typeof propertyFilter === 'number' ? propertyFilter : ''}
          onSave={saveExpense}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
