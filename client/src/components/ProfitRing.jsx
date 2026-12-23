import { useState } from 'react';
import Modal from './Modal.jsx';
import { money } from '../utils.js';

const R = 92;
const LENGTH = 2 * Math.PI * R;

function WithdrawModal({ profit, monthName, onWithdraw, onClose }) {
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const left = Math.round((profit - Number(amount || 0)) * 100) / 100;

  async function submit(e) {
    e.preventDefault();
    if (Number(amount) > profit) return setError(`You can withdraw at most the profit, ${money(profit)}.`);
    setSaving(true);
    setError('');
    try {
      await onWithdraw({ amount: Number(amount), note: note.trim() });
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <Modal title="Withdraw" onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <p>
          {profit < 0 ? 'Loss' : 'Profit'} in {monthName}: <strong className={profit < 0 ? 'loss-text' : 'profit-text'}>{money(Math.abs(profit))}</strong>
        </p>
        <label>
          Amount to withdraw <span className="hint">(at most {money(Math.max(0, profit))})</span>
          <input required type="number" inputMode="decimal" min="0.01" max={Math.max(0.01, profit)} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
        </label>
        <label>
          <span>
            Note <span className="hint">(optional)</span>
          </span>
          <input maxLength="255" value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        {Number(amount) > 0 && (
          <p role="status">
            After this, {monthName} shows a {left < 0 ? 'loss' : 'profit'} of{' '}
            <strong className={left < 0 ? 'loss-text' : 'profit-text'}>{money(Math.abs(left))}</strong>.
          </p>
        )}
        <p className="hint small">Saved as an expense dated today, in the category Withdrawal. The invoice is downloaded as a PDF.</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving…' : 'Withdraw'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/**
 * The month's result as a ring, with the withdraw button in the middle.
 * The ring fills with the part of the income that is profit, or the part of the expenses that income didn't cover.
 * onWithdraw({ amount, note }) saves the withdrawal; it may throw.
 */
export default function ProfitRing({ monthName, income, expenses, withdrawn, onWithdraw }) {
  const [open, setOpen] = useState(false);
  const profit = Math.round((income - expenses) * 100) / 100;
  const loss = profit < 0;
  const canWithdraw = profit > 0; // only a profit can be withdrawn
  const whole = loss ? expenses : income;
  const share = whole ? Math.abs(profit) / whole : 0;
  const percent = `${Math.round(share * 100)}%`;
  const digits = money(Math.abs(profit));

  return (
    <>
      <div className={`panel profit-ring ${loss ? 'loss' : ''}`}>
        <h3>{monthName} (to date)</h3>
        <div className="ring">
          <svg viewBox="0 0 208 208" aria-hidden="true">
            <circle className="ring-track" cx="104" cy="104" r={R} />
            {share > 0 && <circle className="ring-value" cx="104" cy="104" r={R} strokeDasharray={`${share * LENGTH} ${LENGTH}`} />}
          </svg>
          {/* Nothing to withdraw from a loss */}
          <button
            type="button"
            onClick={() => setOpen(true)}
            disabled={!canWithdraw}
            title={canWithdraw ? undefined : `Nothing to withdraw: ${monthName} has no profit`}
            aria-label={canWithdraw ? `Withdraw. Profit in ${monthName}: ${digits}` : `${loss ? 'Loss' : 'Profit'} in ${monthName}: ${digits}. Withdrawal is possible only with a profit.`}
          >
            <span className="ring-result">
              <span className="ring-label">{loss ? 'Loss' : 'Profit'}</span>
              <span className="ring-digits" style={{ fontSize: Math.min(26, 250 / digits.length) }}>
                {digits}
              </span>
              {canWithdraw && <span className="ring-touch">Withdraw</span>}
            </span>
            {canWithdraw && <span className="ring-withdraw">Withdraw</span>}
          </button>
        </div>
        <p className="muted small">
          {loss ? `${percent} of expenses not covered by income` : income ? `${percent} of income is profit` : 'No income yet'}
          {!canWithdraw && (
            <>
              <br />
              Withdrawal is possible only with a profit
            </>
          )}
          {withdrawn > 0 && (
            <>
              <br />
              {money(withdrawn)} withdrawn, counted as an expense
            </>
          )}
        </p>
      </div>
      {open && (
        <WithdrawModal
          profit={profit}
          monthName={monthName}
          onClose={() => setOpen(false)}
          onWithdraw={async (values) => {
            await onWithdraw(values);
            setOpen(false);
          }}
        />
      )}
    </>
  );
}
