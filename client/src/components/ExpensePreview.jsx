import { useEffect, useState } from 'react';
import { api } from '../api.js';
import Modal from './Modal.jsx';
import ExpenseStatus from './ExpenseStatus.jsx';
import { CATEGORY_LABEL, money, monthLabel, todayInBangladesh } from '../utils.js';

const tomorrow = () => new Date(Date.parse(todayInBangladesh()) + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

/** Shows a requested expense, to confirm it or put it off to a future date. onDecide gets { status, spent_on? }.
 *  cash: confirms it as paid from the petty cash instead, then onDecide gets { status, petty_cash }. */
export default function ExpensePreview({ expense, cash, onDecide, onClose }) {
  const [date, setDate] = useState(null); // the future date; null until "Later" is chosen
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [cashLeft, setCashLeft] = useState(); // with cash: the petty cash left in the expense's month; null if none is set
  useEffect(() => {
    if (cash) api.pettyCash(expense.spent_on.slice(0, 7)).then((r) => setCashLeft(r.left), (e) => setError(e.message));
  }, [cash, expense.spent_on]);
  const noCash = cash && cashLeft !== undefined && (cashLeft === null || expense.amount > cashLeft);

  async function decide(decision) {
    setBusy(true);
    setError('');
    try {
      await onDecide(decision);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  const rows = [
    ['Property', expense.property_name ?? 'General / whole building'],
    ['Description', expense.description],
    ['Category', CATEGORY_LABEL[expense.category] || expense.category],
    ['Amount', <strong>{money(expense.amount)}</strong>],
    ['Date', expense.spent_on],
    ['Paid to (vendor)', expense.vendor || '—'],
    [
      'Cash memo',
      expense.memo_file ? (
        <a className="file-link" href={`/api/expenses/${expense.id}/memo`} target="_blank" rel="noreferrer">
          View cash memo
        </a>
      ) : (
        'Not uploaded'
      ),
    ],
    ['Status', <ExpenseStatus status={expense.status} />],
    ...(cash ? [['Petty cash left', cashLeft === undefined ? '…' : cashLeft === null ? 'Not set for this month' : <strong className={noCash ? 'bad' : 'good'}>{money(cashLeft)}</strong>]] : []),
  ];

  return (
    <Modal title={cash ? 'Confirm with petty cash' : 'Confirm expense'} onClose={() => !busy && onClose()}>
      <dl className="preview">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {date === null ? (
        <>
          {noCash && !error && (
            <p className="form-error" role="alert">
              {cashLeft === null
                ? 'No petty cash is set for this month, so this expense can’t be paid from it.'
                : `Not enough petty cash: ${money(Math.max(0, cashLeft))} is left, but this expense is ${money(expense.amount)}.`}
            </p>
          )}
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="form-actions">
            {cash ? (
              <button type="button" className="btn" onClick={onClose} disabled={busy}>
                Cancel
              </button>
            ) : (
              <button type="button" className="btn" onClick={() => setDate(expense.spent_on >= tomorrow() ? expense.spent_on : '')} disabled={busy}>
                Later
              </button>
            )}
            <button type="button" className="btn btn-receive" onClick={() => decide({ status: 'confirmed', ...(cash && { petty_cash: true }) })} disabled={busy || noCash || (cash && cashLeft === undefined)}>
              Confirm
            </button>
          </div>
        </>
      ) : (
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault();
            decide({ status: 'later', spent_on: date });
          }}
        >
          <label>
            New expense date
            <input required autoFocus type="date" min={tomorrow()} value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <p className="hint small">
            {date && date.slice(0, 7) !== expense.spent_on.slice(0, 7)
              ? `The request moves to ${monthLabel(date.slice(0, 7))}, so you will find it in that month.`
              : 'Choose a date after today. The request stays in the list as "Later".'}
          </p>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="form-actions">
            <button type="button" className="btn" onClick={() => (setDate(null), setError(''))} disabled={busy}>
              Back
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Saving…' : 'Save for later'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
