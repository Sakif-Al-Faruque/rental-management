import { useEffect, useState } from 'react';
import { api } from '../api.js';
import ProfitRing from '../components/ProfitRing.jsx';
import { CATEGORY_LABEL, currentMonth, money, monthLabel, monthsDue, ordinal, rentStatus, shiftMonth, STATUS_LABEL, today, isWaiting } from '../utils.js';
import useNow, { greeting, longDate } from '../useNow.js';

const TOP_EXPENSES = 5;
const URGENCY = { overdue: 0, partial: 1, due: 2 };

function PropertyCard({ property: p, onOpen }) {
  const vacant = p.status === 'vacant';
  return (
    <li className="card property-card">
      <div className="prop">
        <span className={`type-icon ${p.type}`} title={p.type}>
          {p.type === 'apartment' ? '🏠' : '🏪'}
        </span>
        <div>
          <div className="strong">{p.name}</div>
          <div className="muted small">{p.address}</div>
        </div>
      </div>
      <div>
        <span className={`badge ${p.status}`}>{vacant ? 'Not rented' : STATUS_LABEL[p.status]}</span>
      </div>
      <div className="property-card-info">
        {vacant ? (
          <span className="strong">{money(p.monthly_rent)} per month</span>
        ) : (
          <>
            <span className="strong">{money(p.due_amount)} to collect</span>
            <span className="muted small">
              {p.tenant_name} · {p.status === 'overdue' ? monthsDue(p.due_months) : `due ${ordinal(p.due_day)}`}
            </span>
          </>
        )}
      </div>
      <button className="btn btn-small btn-primary" aria-label={`Open ${p.name} in Rent`} onClick={() => onOpen(p)}>
        Open in Rent
      </button>
    </li>
  );
}

// Shows the first `limit` properties; the count in the title is of all of them
function PropertyGrid({ title, properties, empty, onOpen, limit = Infinity }) {
  const shown = properties.slice(0, limit);
  return (
    <section className="dash-section">
      <h2>
        {title} <span className="count">{properties.length}</span>
      </h2>
      {properties.length ? (
        <ul className="property-grid">
          {shown.map((p) => (
            <PropertyCard key={p.id} property={p} onOpen={onOpen} />
          ))}
        </ul>
      ) : (
        <p className="panel empty">{empty}</p>
      )}
      {properties.length > shown.length && (
        <a className="grid-more" href="#rent">
          {properties.length - shown.length} more on the Rent page ›
        </a>
      )}
    </section>
  );
}
// Same figures as the cards on the Rent page: empty properties are not expected to pay, and unpaid rent of
// earlier months is still to be collected
function RentTotal({ monthName, properties }) {
  const rented = properties.filter((p) => p.status !== 'vacant');
  const collected = properties.reduce((s, p) => s + p.paid_amount, 0);
  const received = properties.reduce((s, p) => s + p.received_amount, 0);
  // this month's rent (none for a tenant who moved in after the 1st) + what earlier months still owed
  const expected = rented.reduce((s, p) => s + (p.charge ?? 0) + (p.prev_due ?? 0), 0);
  const left = rented.reduce((s, p) => s + p.due_amount, 0);
  const pct = expected ? Math.min(100, Math.round((collected / expected) * 100)) : 0;
  const receivedPct = expected ? Math.min(100, Math.round((received / expected) * 100)) : 0;
  return (
    <section className="dash-section">
      <h2>Rent collected in {monthName}</h2>
      <div className="rent-totals">
        <div className="card rent-total">
          <span className="card-label">Collected</span>
          <span className="card-value">
            <span className="info">{money(collected)}</span>
            <small> / {money(expected)}</small>
          </span>
          <div className="progress info">
            <div style={{ width: `${pct}%` }} />
          </div>
          <span className="card-sub">
            {expected ? `${pct}% collected · ${money(left)} left to collect` : 'No rented properties yet'}
          </span>
        </div>
        <div className="card rent-total">
          <span className="card-label">Received</span>
          <span className="card-value">
            <span className="good">{money(received)}</span>
            <small> / {money(expected)}</small>
          </span>
          <div className="progress">
            <div style={{ width: `${receivedPct}%` }} />
          </div>
          <span className="card-sub">
            {expected ? `${receivedPct}% received · ${money(Math.max(0, collected - received))} collected but not received yet` : 'No rented properties yet'}
          </span>
        </div>
      </div>
    </section>
  );
}

// Two periods side by side. columns: [{ label, income, expenses }], the recent one first
function PnlSummary({ title, columns }) {
  const rows = [
    ['Income', (c) => c.income],
    ['Expenses', (c) => c.expenses],
    ['Net profit', (c) => c.income - c.expenses],
  ];
  return (
    <div className="panel">
      <div className="panel-title">
        <h3>{title}</h3>
      </div>
      <div className="table-wrap">
        <table className="table compact">
          <thead>
            <tr>
              <th />
              {columns.map((c) => (
                <th key={c.label} className="num">
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, pick], i) => (
              <tr key={label}>
                <td className={i === 2 ? 'strong' : ''}>{label}</td>
                {columns.map((c) => (
                  <td key={c.label} className={`num ${i === 2 ? `strong ${pick(c) < 0 ? 'neg' : ''}` : ''}`}>
                    {money(pick(c))}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Clock() {
  const now = useNow();
  return (
    <div className="dash-clock">
      <time>{now.toLocaleTimeString()}</time>
      <span className="muted">{longDate(now)}</span>
    </div>
  );
}

const totals = (m) => ({ income: m.income.total, expenses: m.expenses.total });
const yearTotals = (months) => ({
  income: months.reduce((s, m) => s + m.income.total, 0),
  expenses: months.reduce((s, m) => s + m.expenses.total, 0),
});

// Admin only: App.jsx hides this page from staff. Always about today, whatever month the other pages show.
export default function DashboardPage({ user, covered, onCover, onOpenRent }) {
  const [data, setData] = useState(null); // { month, properties, expenses, pnl }
  const [error, setError] = useState('');

  const [changes, setChanges] = useState(0);
  const [invoiceError, setInvoiceError] = useState('');

  // Loads again after a withdrawal, and when the cover opens, which can be long after the page was opened
  useEffect(() => {
    let cancelled = false;
    const month = currentMonth();
    Promise.all([api.listProperties(month), api.listExpenses(month), api.pnl(Number(month.slice(0, 4)))])
      .then(([properties, expenses, pnl]) => {
        if (cancelled) return;
        setData({ month, properties: properties.map((p) => ({ ...p, status: rentStatus(p, month) })), expenses, pnl });
        setError('');
      })
      .catch((e) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [covered, changes]);

  async function withdraw({ amount, note }) {
    const saved = await api.createExpense({ property_id: null, category: 'withdrawal', amount, spent_on: today(), description: note || 'Profit withdrawal' });
    setChanges((n) => n + 1);
    // The money is recorded by now, so a failure here must not look like a failed withdrawal
    try {
      setInvoiceError('');
      const { downloadInvoice } = await import('../invoice.js');
      await downloadInvoice(saved, user.username);
    } catch (err) {
      console.error(err);
      setInvoiceError('The withdrawal is saved, but its invoice could not be made. Download it from the Expenses page.');
    }
  }

  const header = (
    <header className="page-header">
      <div>
        <h1>Dashboard</h1>
        <p className="muted">
          {greeting(new Date())}, {user.username}
        </p>
      </div>
      <div className="dash-header-right">
        <Clock />
        <button className="btn btn-small" onClick={onCover}>
          Show cover
        </button>
      </div>
    </header>
  );

  if (!data) {
    return (
      <>
        {header}
        {error ? <div className="banner error">{error}</div> : <p className="empty">Loading…</p>}
      </>
    );
  }

  const { month, properties, expenses, pnl } = data;
  const monthName = monthLabel(month);
  // The dashboard shows the 4 vacant properties with the highest rent, and the 4 with the most unpaid rent
  const vacant = properties.filter((p) => p.status === 'vacant').sort((a, b) => b.monthly_rent - a.monthly_rent);
  const unpaid = properties.filter((p) => p.status in URGENCY).sort((a, b) => b.due_amount - a.due_amount || URGENCY[a.status] - URGENCY[b.status]);
  const top = expenses.filter((e) => !isWaiting(e)).sort((a, b) => b.amount - a.amount).slice(0, TOP_EXPENSES);
  const thisMonth = pnl.current.find((m) => m.period === month);
  const lastPeriod = shiftMonth(month, -1);
  const lastMonth = [...pnl.current, ...pnl.previous].find((m) => m.period === lastPeriod);

  return (
    <>
      {header}
      {error && <div className="banner error">{error}</div>}
      {invoiceError && <div className="banner error" role="alert">{invoiceError}</div>}

      <RentTotal monthName={monthName} properties={properties} />

      <section className="dash-section">
        <h2>Profit &amp; loss</h2>
        <div className="dash-result">
          <ProfitRing monthName={monthName} {...totals(thisMonth)} withdrawn={thisMonth.expenses.withdrawal ?? 0} onWithdraw={withdraw} />
          <div className="dash-pnl">
            <PnlSummary
              title="By month"
              columns={[
                { label: `${monthName} (to date)`, ...totals(thisMonth) },
                { label: monthLabel(lastPeriod), ...totals(lastMonth) },
              ]}
            />
            <PnlSummary
              title="By year"
              columns={[
                { label: `${pnl.year} (to date)`, ...yearTotals(pnl.current) },
                { label: String(pnl.year - 1), ...yearTotals(pnl.previous) },
              ]}
            />
          </div>
        </div>
      </section>

      <PropertyGrid
        title="Not rented yet"
        properties={vacant}
        limit={4}
        empty={properties.length ? 'Every property is rented.' : 'No properties yet. Add them on the Rent page.'}
        onOpen={onOpenRent}
      />
      <PropertyGrid
        title={`Rent not fully paid for ${monthName}`}
        properties={unpaid}
        limit={4}
        empty={properties.length > vacant.length ? `All rent for ${monthName} is paid.` : 'No rented properties.'}
        onOpen={onOpenRent}
      />

      <section className="dash-section">
        <h2>Top expenses in {monthName}</h2>
        <div className="panel">
          {top.length ? (
            <div className="table-wrap">
              <table className="table stack">
                <thead>
                  <tr>
                    <th>Expense</th>
                    <th>Property</th>
                    <th>Category</th>
                    <th className="num">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {top.map((e) => (
                    <tr key={e.id}>
                      <td>
                        <div className="strong">{e.description}</div>
                        <div className="muted small">{e.spent_on}</div>
                      </td>
                      <td data-label="Property">{e.property_name ?? <span className="muted">General</span>}</td>
                      <td data-label="Category">
                        <span className="badge category">{CATEGORY_LABEL[e.category] || e.category}</span>
                      </td>
                      <td className="num strong" data-label="Amount">{money(e.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="empty">No expenses recorded for {monthName}.</p>
          )}
        </div>
      </section>
    </>
  );
}
