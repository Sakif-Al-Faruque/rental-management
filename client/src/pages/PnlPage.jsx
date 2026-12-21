import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { CATEGORY_LABEL, currentMonth, EXPENSE_CATEGORIES, money, moneyCompact } from '../utils.js';
import PeriodBar from '../components/PeriodBar.jsx';
import ComparisonChart from '../components/ComparisonChart.jsx';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// Validated categorical slots 1 and 2 (blue, orange) from the chart palette
const COLOR_CURRENT = '#257de0';
const COLOR_PREVIOUS = '#f47230';

const pct = (part, whole) => (whole ? `${Math.round((part / whole) * 100)}%` : '—');

function sumMonths(months, pick) {
  return months.reduce((s, m) => s + pick(m), 0);
}

// "▲ 12% vs 2025" with icon + text so the colour never carries the meaning alone.
// lowerIsBetter: for costs, a decrease is shown as good (green)
function Delta({ now, before, label, lowerIsBetter = false }) {
  if (!before) return <span className="card-sub">No data for {label}</span>;
  const change = ((now - before) / Math.abs(before)) * 100;
  const up = change >= 0;
  const good = lowerIsBetter ? !up : up;
  return (
    <span className={`card-sub delta ${good ? 'up' : 'down'}`}>
      {up ? '▲' : '▼'} {Math.abs(change).toFixed(1)}% vs {label}
    </span>
  );
}

export default function PnlPage({ month, setMonth }) {
  const year = Number(month.slice(0, 4));
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [chartView, setChartView] = useState('chart');
  const monthsRef = useRef(null);

  // On narrow screens the twelve months scroll sideways: start at the current month
  useEffect(() => {
    const wrap = monthsRef.current;
    const column = wrap?.querySelector('th.current-col');
    if (wrap) wrap.scrollLeft = column ? column.offsetLeft + column.offsetWidth - wrap.clientWidth : 0;
  }, [data]);

  useEffect(() => {
    let cancelled = false;
    api
      .pnl(year)
      .then((d) => !cancelled && (setData(d), setError('')))
      .catch((e) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [year]);

  if (!data) {
    return error ? <div className="banner error">{error}</div> : <p className="empty">Loading…</p>;
  }

  // Months after the current one have not happened yet
  const now = currentMonth();
  const isFuture = (period) => period > now;
  const current = data.current;
  const previous = data.previous;

  const totals = (months) => ({
    rent: sumMonths(months, (m) => m.income.rent),
    pettyCash: sumMonths(months, (m) => m.income.petty_cash),
    income: sumMonths(months, (m) => m.income.total),
    expenses: sumMonths(months, (m) => m.expenses.total),
    profit: sumMonths(months, (m) => m.profit),
  });
  const cur = totals(current);
  const prev = totals(previous);
  // Like-for-like: compare this year so far with the same months last year
  const elapsed = current.filter((m) => !isFuture(m.period)).length;
  const prevSamePeriod = totals(previous.slice(0, elapsed));
  const compareLabel = elapsed < 12 ? `${MONTHS[0]}–${MONTHS[Math.max(0, elapsed - 1)]} ${year - 1}` : String(year - 1);

  // What was paid from the petty cash, then the built-in categories, then the ones the admin added
  const used = current.flatMap((m) => Object.keys(m.expenses)).filter((c) => !['total', 'petty_cash'].includes(c));
  const categories = [...new Set(['petty_cash', ...EXPENSE_CATEGORIES.map(([c]) => c), ...used.sort((a, b) => a.localeCompare(b))])].filter((c) => current.some((m) => m.expenses[c]));

  const cell = (m, value, className = '') =>
    isFuture(m.period) ? (
      <td key={m.period} className="num muted">—</td>
    ) : (
      <td key={m.period} className={`num ${className} ${m.period === now ? 'current-col' : ''}`}>
        {value ? money(value) : <span className="muted">0</span>}
      </td>
    );

  const series = [
    { name: String(year - 1), color: COLOR_PREVIOUS, values: previous.map((m) => m.profit) },
    { name: String(year), color: COLOR_CURRENT, values: current.map((m) => (isFuture(m.period) ? null : m.profit)) },
  ];

  return (
    <>
      <header className="page-header">
        <div>
          <h1>Profit &amp; Loss</h1>
          <p className="muted">Received rent minus expenses, month by month and year by year</p>
        </div>
      </header>

      {error && <div className="banner error">{error}</div>}

      <PeriodBar value={month} onChange={setMonth} yearMode />

      <section className="cards">
        <div className="card">
          <span className="card-label">Income {year}</span>
          <span className="card-value">{money(cur.income)}</span>
          <Delta now={cur.income} before={prevSamePeriod.income} label={compareLabel} />
        </div>
        <div className="card">
          <span className="card-label">Expenses {year}</span>
          <span className="card-value">{money(cur.expenses)}</span>
          <Delta now={cur.expenses} before={prevSamePeriod.expenses} label={compareLabel} lowerIsBetter />
        </div>
        <div className="card">
          <span className="card-label">Net profit {year}</span>
          <span className={`card-value ${cur.profit >= 0 ? 'good' : 'bad'}`}>{money(cur.profit)}</span>
          <Delta now={cur.profit} before={prevSamePeriod.profit} label={compareLabel} />
        </div>
        <div className="card">
          <span className="card-label">Profit margin</span>
          <span className="card-value">{pct(cur.profit, cur.income)}</span>
          <span className="card-sub">
            {year - 1}: {pct(prev.profit, prev.income)}
          </span>
        </div>
      </section>

      <section className="panel">
        <div className="panel-title">
          <h3>Monthly P&amp;L · {year}</h3>
          <span className="muted small">Income is the rent received for each month</span>
        </div>
        <div className="table-wrap" ref={monthsRef}>
          <table className="table compact pnl-table">
            <thead>
              <tr>
                <th />
                {MONTHS.map((m, i) => (
                  <th key={m} className={`num ${current[i].period === now ? 'current-col' : ''}`}>
                    {m}
                  </th>
                ))}
                <th className="num total-col">{year}</th>
              </tr>
            </thead>
            <tbody>
              <tr className="section-row">
                <td colSpan={14}>
                  <span>Income</span>
                </td>
              </tr>
              <tr>
                <td>Received rent</td>
                {current.map((m) => cell(m, m.income.rent))}
                <td className="num total-col">{money(cur.rent)}</td>
              </tr>
              {cur.pettyCash > 0 && (
                <tr>
                  <td>Remaining petty cash</td>
                  {current.map((m) => cell(m, m.income.petty_cash))}
                  <td className="num total-col">{money(cur.pettyCash)}</td>
                </tr>
              )}
              <tr className="subtotal">
                <td>Total income</td>
                {current.map((m) => cell(m, m.income.total))}
                <td className="num total-col">{money(cur.income)}</td>
              </tr>

              <tr className="section-row">
                <td colSpan={14}>
                  <span>Expenses</span>
                </td>
              </tr>
              {categories.map((c) => (
                <tr key={c}>
                  <td>{c === 'petty_cash' ? 'Used petty cash' : CATEGORY_LABEL[c] || c}</td>
                  {current.map((m) => cell(m, m.expenses[c] || 0))}
                  <td className="num total-col">{money(sumMonths(current, (m) => m.expenses[c] || 0))}</td>
                </tr>
              ))}
              {categories.length === 0 && (
                <tr>
                  <td colSpan={14} className="muted">
                    No expenses
                  </td>
                </tr>
              )}
              <tr className="subtotal">
                <td>Total expenses</td>
                {current.map((m) => cell(m, m.expenses.total))}
                <td className="num total-col">{money(cur.expenses)}</td>
              </tr>
            </tbody>
            <tfoot>
              <tr>
                <td>Net profit</td>
                {current.map((m) => cell(m, m.profit, m.profit < 0 ? 'neg' : ''))}
                <td className={`num total-col ${cur.profit < 0 ? 'neg' : ''}`}>{money(cur.profit)}</td>
              </tr>
              <tr className="margin-row">
                <td>Margin</td>
                {current.map((m) => (
                  <td key={m.period} className="num muted">
                    {isFuture(m.period) ? '—' : pct(m.profit, m.income.total)}
                  </td>
                ))}
                <td className="num total-col">{pct(cur.profit, cur.income)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <section className="panel">
        <div className="panel-title">
          <h3>Yearly P&amp;L</h3>
          <span className="muted small">Click a year to view it</span>
        </div>
        <div className="table-wrap">
          <table className="table compact stack">
            <thead>
              <tr>
                <th>Year</th>
                <th className="num">Income</th>
                <th className="num">Expenses</th>
                <th className="num">Net profit</th>
                <th className="num">Margin</th>
                <th className="num">Profit change</th>
              </tr>
            </thead>
            <tbody>
              {data.years.map((y, i) => {
                const before = data.years[i + 1];
                const change = before?.profit ? ((y.profit - before.profit) / Math.abs(before.profit)) * 100 : null;
                return (
                  <tr
                    key={y.year}
                    className={`clickable ${y.year === year ? 'selected' : ''}`}
                    onClick={() => setMonth(y.year === Number(now.slice(0, 4)) ? now : `${y.year}-12`)}
                  >
                    <td className="strong">
                      {y.year}
                      {y.year === Number(now.slice(0, 4)) && <span className="muted small"> (to date)</span>}
                    </td>
                    <td className="num" data-label="Income">{money(y.income)}</td>
                    <td className="num" data-label="Expenses">{money(y.expenses)}</td>
                    <td className={`num strong ${y.profit < 0 ? 'neg' : ''}`} data-label="Net profit">{money(y.profit)}</td>
                    <td className="num" data-label="Margin">{pct(y.profit, y.income)}</td>
                    <td className="num" data-label="Profit change">
                      {change === null ? (
                        <span className="muted">—</span>
                      ) : (
                        <span className={`delta ${change >= 0 ? 'up' : 'down'}`}>
                          {change >= 0 ? '▲' : '▼'} {Math.abs(change).toFixed(1)}%
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {data.years.length === 0 && (
                <tr>
                  <td colSpan={6} className="muted">
                    No data yet
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel chart-panel">
        <div className="panel-title">
          <div>
            <h3>
              Monthly net profit: {year - 1} vs {year}
            </h3>
            <div className="legend">
              {series.map((s) => (
                <span key={s.name} className="legend-item">
                  <span className="swatch" style={{ background: s.color }} />
                  {s.name}
                </span>
              ))}
            </div>
          </div>
          <div className="segmented">
            <button className={chartView === 'chart' ? 'active' : ''} onClick={() => setChartView('chart')}>
              Chart
            </button>
            <button className={chartView === 'table' ? 'active' : ''} onClick={() => setChartView('table')}>
              Table
            </button>
          </div>
        </div>
        {chartView === 'chart' ? (
          <ComparisonChart
            labels={MONTHS}
            series={series}
            format={money}
            formatAxis={moneyCompact}
            title={`Monthly net profit, ${year - 1} compared with ${year}`}
          />
        ) : (
          <div className="table-wrap">
            <table className="table compact">
              <thead>
                <tr>
                  <th>Month</th>
                  <th className="num">{year - 1}</th>
                  <th className="num">{year}</th>
                  <th className="num">Difference</th>
                </tr>
              </thead>
              <tbody>
                {MONTHS.map((label, i) => {
                  const a = series[0].values[i];
                  const b = series[1].values[i];
                  return (
                    <tr key={label}>
                      <td>{label}</td>
                      <td className="num">{money(a)}</td>
                      <td className="num">{b === null ? '—' : money(b)}</td>
                      <td className={`num ${b !== null && b - a < 0 ? 'neg' : ''}`}>{b === null ? '—' : money(b - a)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
