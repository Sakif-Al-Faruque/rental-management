import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRowScroll } from '../useRowScroll.js';
import { api } from '../api.js';
import { CATEGORY_LABEL, EXPENSE_CATEGORIES, builtInCategories, EXPENSE_STATUSES, expenseStatus, isWaiting, money, monthLabel } from '../utils.js';
import PeriodBar from '../components/PeriodBar.jsx';
import BulkExpenseConfirm from '../components/BulkExpenseConfirm.jsx';
import CategoryForm from '../components/CategoryForm.jsx';
import LocationToggle from '../components/LocationToggle.jsx';
import ExpenseForm from '../components/ExpenseForm.jsx';
import ExpensePreview from '../components/ExpensePreview.jsx';
import ExpenseStatus from '../components/ExpenseStatus.jsx';
import PettyCashForm from '../components/PettyCashForm.jsx';
import PropertyOptions from '../components/PropertyOptions.jsx';
import { LogModal } from '../components/ActivityList.jsx';

const nameOf = (category) => CATEGORY_LABEL[category] || category; // added categories are stored by their name
const GENERAL = 'general'; // filter value for building-wide expenses

export default function ExpensesPage({ user, month, setMonth, location, setLocation }) {
  const isAdmin = user.role === 'admin'; // staff see only their own rows and can't delete; the server enforces both
  const [yearMode, setYearMode] = useState(false);
  const period = yearMode ? month.slice(0, 4) : month;
  const [allExpenses, setExpenses] = useState([]);
  const [allSummary, setSummary] = useState({ properties: [], general_expenses: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [propertyFilter, setPropertyFilter] = useState('all'); // 'all' | GENERAL | property id
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null); // expense object, or {} for new
  const [confirming, setConfirming] = useState(null); // the request shown to the admin, with cash: true for the petty cash
  const [categories, setCategories] = useState([]); // the ones the admin added: { name, petty_cash }
  const [addingCategory, setAddingCategory] = useState(false);
  const [settingPettyCash, setSettingPettyCash] = useState(false);
  const [selected, setSelected] = useState(() => new Set()); // expense ids
  const [bulkOpen, setBulkOpen] = useState(false);
  const [logOf, setLogOf] = useState(null);

  const load = useCallback(async () => {
    try {
      const [list, sum, added] = await Promise.all([api.listExpenses(period), api.expenseSummary(period), api.listCategories()]);
      setExpenses(list);
      setSummary(sum);
      setCategories(added);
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

  // The location applies to the whole page, like on the Rent page: the blocks, the panels and the list.
  // Building-wide expenses belong to no location, so they show only with every location. Petty cash is for all locations.
  const summary = useMemo(
    () => (location ? { ...allSummary, properties: allSummary.properties.filter((p) => p.location === location), general_expenses: 0 } : allSummary),
    [allSummary, location]
  );
  const expenses = useMemo(() => {
    if (!location) return allExpenses;
    const here = new Set(summary.properties.map((p) => p.id));
    return allExpenses.filter((e) => here.has(e.property_id));
  }, [allExpenses, summary, location]);
  useEffect(() => setPropertyFilter('all'), [location]);

  // By property, By category and the expense list show 5 rows at a time; the rest scroll
  const byProperty = useRowScroll(5);
  const byCategoryBox = useRowScroll(5);
  const listBox = useRowScroll(5);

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
    for (const e of expenses) if (expenseStatus(e) === 'confirmed') m.set(e.category, (m.get(e.category) || 0) + e.amount);
    return [...m].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount);
  }, [expenses]);
  const confirmedCount = expenses.filter((e) => expenseStatus(e) === 'confirmed').length;
  const pettyCash = summary.petty_cash ?? 0;
  const pettyUsed = summary.petty_cash_used ?? 0;
  const pettyLeft = Math.max(0, Math.round((pettyCash - pettyUsed) * 100) / 100); // what the Cash button paid is taken off
  const exceeded = totals.expenses - pettyCash;
  const waiting = expenses.filter(isWaiting).reduce((s, e) => s + e.amount, 0);
  const requests = expenses.filter((e) => e.status === 'pending');
  const pendingTotal = requests.reduce((s, e) => s + e.amount, 0);
  // The pending block opens the table with only the pending requests
  function showPending() {
    setStatusFilter('pending');
    document.getElementById('expense-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  const maxCategory = byCategory[0]?.amount || 1;

  const visible = expenses.filter((e) => {
    if (propertyFilter === GENERAL && e.property_id !== null) return false;
    if (propertyFilter !== 'all' && propertyFilter !== GENERAL && e.property_id !== propertyFilter) return false;
    if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
    if (statusFilter !== 'all' && expenseStatus(e) !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    if (q && ![e.description, e.vendor, e.property_name, e.property_code].some((v) => v?.toLowerCase().includes(q))) return false;
    return true;
  });
  // Only pending requests can be selected. A selected one that the filters hide is left alone.
  const pending = isAdmin ? visible.filter((e) => e.status === 'pending') : [];
  const chosen = pending.filter((e) => selected.has(e.id));
  const allChosen = chosen.length === pending.length;
  const toggle = (id) => {
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    setSelected(next);
  };
  const noCash = new Set(categories.filter((c) => !c.petty_cash).map((c) => c.name));
  const visibleTotal = visible.reduce((s, e) => s + e.amount, 0);

  const toggleProperty = (value) => setPropertyFilter((cur) => (cur === value ? 'all' : value));
  const periodName = yearMode ? period : monthLabel(period);

  async function saveExpense(data) {
    if (editing?.id) await api.updateExpense(editing.id, data);
    else await api.createExpense(data);
    await load();
    setEditing(null);
  }

  async function decide(decision) {
    await api.decideExpense(confirming.id, { ...decision, amount: confirming.amount });
    await load();
    setConfirming(null);
  }

  async function confirmSelected(items) {
    await api.confirmExpenses(items);
    await load();
    setSelected(new Set());
    setBulkOpen(false);
  }

  async function savePettyCash(amount) {
    await api.addPettyCash(month, amount);
    await load();
    setSettingPettyCash(false);
  }

  async function addCategory(category, oldName) {
    await (oldName ? api.updateCategory(oldName, category) : api.createCategory(category));
    await load();
    setAddingCategory(false);
  }

  async function invoice(withdrawal) {
    try {
      const { downloadInvoice } = await import('../invoice.js');
      await downloadInvoice(withdrawal, user.username);
    } catch (err) {
      console.error(err);
      setError('The invoice could not be made. Please try again.');
    }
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
        <div className="header-actions">
          {isAdmin && (
            <button className="btn" onClick={() => setAddingCategory(true)}>
              Add Expense category
            </button>
          )}
          <button className="btn btn-danger btn-icon" onClick={() => setEditing({})}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 4v16m0 0 7-7m-7 7-7-7" />
            </svg>
            Request expense
          </button>
        </div>
      </header>

      {error && <div className="banner error">{error}</div>}

      <PeriodBar value={month} onChange={setMonth} yearMode={yearMode} setYearMode={setYearMode}>
        {isAdmin && <LocationToggle value={location} onChange={setLocation} />}
      </PeriodBar>

      <section className="cards expense-cards">
        <div className="card">
          <span className="card-label">Total expenses</span>
          <span className="card-value">{money(totals.expenses)}</span>
          <span className="card-sub">{waiting ? `${money(waiting)} more not confirmed yet` : `${confirmedCount} confirmed in ${periodName}`}</span>
        </div>
        <button type="button" className="card card-link card-button" onClick={showPending}>
          <span className="card-label">Remaining expenses</span>
          <span className={`card-value ${pendingTotal ? 'bad' : ''}`}>{money(pendingTotal)}</span>
          <span className="card-sub">
            {requests.length} {requests.length === 1 ? 'request' : 'requests'} pending, not confirmed yet
          </span>
          <span className="card-more">See them ›</span>
        </button>
        {isAdmin && (
          <>
            <div className="card">
              <span className="card-label">Petty cash</span>
              <span className="card-value">{money(pettyLeft)}</span>
              <span className="card-sub">
                {money(pettyCash)} − {money(pettyUsed)} used
                <br />
                {yearMode ? (
                  `all months of ${periodName}`
                ) : (
                  <button className="link" onClick={() => setSettingPettyCash(true)}>
                    Add amount
                  </button>
                )}
              </span>
            </div>
            <div className="card">
              <span className="card-label">Exceeded amount</span>
              <span className={`card-value ${exceeded > 0 ? 'bad' : 'good'}`}>{money(exceeded)}</span>
              <span className="card-sub">{exceeded < 0 ? 'petty cash not used up' : 'total expenses − petty cash'}</span>
            </div>
          </>
        )}
        <div className="card">
          <span className="card-label">Biggest cost</span>
          <span className="card-value">{byCategory[0] ? nameOf(byCategory[0].category) : '—'}</span>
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
          <div className="table-wrap row-scroll" ref={byProperty}>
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
            <ul className="bars row-scroll" ref={byCategoryBox}>
              {byCategory.map(({ category, amount }) => {
                const pct = Math.round((amount / (totals.expenses || 1)) * 100);
                return (
                  <li key={category}>
                    <button
                      className={`bar-row ${categoryFilter === category ? 'selected' : ''}`}
                      onClick={() => setCategoryFilter((c) => (c === category ? 'all' : category))}
                      title={`${nameOf(category)}: ${money(amount)} (${pct}% of expenses)`}
                    >
                      <span className="bar-label">{nameOf(category)}</span>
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

      <section className="panel" id="expense-list">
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
            <PropertyOptions properties={summary.properties} />
          </select>
          <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
            <option value="all">All categories</option>
            {builtInCategories(categories).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
            {categories.map(({ name }) => (
              <option key={name}>{name}</option>
            ))}
          </select>
          <select aria-label="Status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">All statuses</option>
            {EXPENSE_STATUSES.map(([value, label]) => (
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
          {(propertyFilter !== 'all' || categoryFilter !== 'all' || statusFilter !== 'all' || search) && (
            <button
              className="link"
              onClick={() => {
                setPropertyFilter('all');
                setCategoryFilter('all');
                setStatusFilter('all');
                setSearch('');
              }}
            >
              Clear filters
            </button>
          )}
        </div>

        {pending.length > 0 && (
          <div className="select-bar">
            <label>
              <input
                type="checkbox"
                checked={allChosen}
                ref={(box) => {
                  if (box) box.indeterminate = chosen.length > 0 && !allChosen;
                }}
                onChange={() => setSelected(new Set(allChosen ? [] : pending.map((e) => e.id)))}
              />
              Select all
            </label>
            <span className="muted small" role="status" title="Selected / pending requests shown">
              {chosen.length}/{pending.length}
            </span>
            {chosen.length > 0 && (
              <div className="select-actions">
                <button className="btn btn-small btn-receive" onClick={() => setBulkOpen(true)}>
                  Confirm selected · {money(chosen.reduce((s, e) => s + e.amount, 0))}
                </button>
              </div>
            )}
          </div>
        )}

        {loading ? (
          <p className="empty">Loading…</p>
        ) : (
          <div className="table-wrap row-scroll" ref={listBox}>
            <table className="table stack">
              <thead>
                <tr>
                  {pending.length > 0 && <th aria-label="Select" />}
                  <th>Date</th>
                  <th>Property</th>
                  <th>Category</th>
                  <th>Title</th>
                  <th className="num">Amount</th>
                  <th>Status</th>
                  <th className="num">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.length === 0 && (
                  <tr className="empty-row">
                    <td colSpan={99}>{expenses.length === 0 ? `No expenses recorded for ${periodName}.` : 'No expenses match the filters.'}</td>
                  </tr>
                )}
                {visible.map((e) => (
                  <tr key={e.id}>
                    {pending.length > 0 && (
                      <td className="check-cell">
                        {e.status === 'pending' && (
                          <label className="row-check">
                            <input type="checkbox" aria-label={`Select ${e.description}`} checked={selected.has(e.id)} onChange={() => toggle(e.id)} />
                          </label>
                        )}
                      </td>
                    )}
                    <td className="nowrap" data-label="Date">{e.spent_on}</td>
                    <td data-label="Property">{e.property_name ?? <span className="muted">General</span>}</td>
                    <td data-label="Category">
                      <span className="badge category">{nameOf(e.category)}</span>
                    </td>
                    <td className="stack-title">
                      <div>{e.description}</div>
                      {e.vendor && <div className="muted small">{e.vendor}</div>}
                      {e.memo_file && (
                        <a className="file-link small" href={`/api/expenses/${e.id}/memo`} target="_blank" rel="noreferrer">
                          View cash memo
                        </a>
                      )}
                    </td>
                    <td className="num strong" data-label="Amount">{money(e.amount)}</td>
                    <td data-label="Status">
                      <ExpenseStatus status={expenseStatus(e)} pettyCash={e.petty_cash} />
                    </td>
                    <td className="num actions">
                      {isAdmin && isWaiting(e) && (
                        <button className="link confirm-link" onClick={() => setConfirming(e)}>
                          Confirm
                        </button>
                      )}
                      {isAdmin && isWaiting(e) && !noCash.has(e.category) && (
                        <button className="link confirm-link" onClick={() => setConfirming({ ...e, cash: true })}>
                          Cash
                        </button>
                      )}
                      {(isAdmin || isWaiting(e)) && e.category !== 'withdrawal' && (
                        <button className="link" onClick={() => setEditing(e)}>
                          Modify
                        </button>
                      )}
                      {isAdmin && (
                        <>
                          {e.category === 'withdrawal' && (
                            <button className="link" onClick={() => invoice(e)}>
                              Invoice
                            </button>
                          )}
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
                  <td colSpan={pending.length > 0 ? 5 : 4}>
                    {visible.length} {visible.length === 1 ? 'expense' : 'expenses'}
                    {visible.length !== expenses.length && ` (filtered from ${expenses.length})`}
                  </td>
                  <td className="num">{money(visibleTotal)}</td>
                  <td colSpan="2" />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      {logOf && <LogModal type="expense" id={logOf.id} name={logOf.description} onClose={() => setLogOf(null)} />}
      {settingPettyCash && (
        <PettyCashForm monthName={periodName} left={pettyLeft} onSave={savePettyCash} onClose={() => setSettingPettyCash(false)} />
      )}
      {addingCategory && <CategoryForm added={categories} onSave={addCategory} onClose={() => setAddingCategory(false)} />}
      {bulkOpen && chosen.length > 0 && <BulkExpenseConfirm expenses={chosen} onSave={confirmSelected} onClose={() => setBulkOpen(false)} />}
      {confirming && <ExpensePreview expense={confirming} cash={confirming.cash} onDecide={decide} onClose={() => setConfirming(null)} />}
      {editing && (
        <ExpenseForm
          expense={editing.id ? editing : null}
          properties={summary.properties}
          categories={categories}
          defaultPropertyId={typeof propertyFilter === 'number' ? propertyFilter : ''}
          onSave={saveExpense}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
