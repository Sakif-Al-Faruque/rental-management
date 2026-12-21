import { useState } from 'react';
import Modal from './Modal.jsx';
import { collectedBy, money, monthLabel, monthsDue, PAYMENT_METHODS, today } from '../utils.js';

// What can be done with the selected rows. amount: what a property adds to it; 0 leaves the property out.
export const BULK_STEPS = {
  collect: {
    button: 'Collect selected',
    style: 'btn-primary',
    amount: (p) => p.due_amount,
    title: 'Collect from',
    text: (month) => `Records the full due rent of each as paid, for ${month}.`,
    about: (p) => monthsDue(p.due_months),
    date: ['paid_on', 'Paid on'],
    save: 'Collect',
  },
  send: {
    button: 'Send collection',
    style: 'btn-send',
    amount: (p) => p.collected_amount,
    title: 'Send collection of',
    text: (month) => `Sends on what was collected for ${month}. It stays pending until it is received.`,
    about: (p) => collectedBy(p.collected_by),
    date: ['on', 'Sent on'],
    save: 'Send',
  },
  receive: {
    button: 'Receive collection',
    style: 'btn-receive',
    amount: (p) => p.pending_amount,
    title: 'Receive collection of',
    text: (month) => `Confirms that the pending collection for ${month} has arrived.`,
    about: (p) => collectedBy(p.collected_by),
    date: ['on', 'Received on'],
    save: 'Receive',
  },
};

// Collects, sends or receives the rent of several properties, all together or not at all
export default function BulkPaymentForm({ step, properties, month, onSave, onClose }) {
  const { amount, title, text, about, date, save, style } = BULK_STEPS[step];
  const [dateField, dateLabel] = date;
  const [form, setForm] = useState({ [dateField]: today(), method: 'cash', note: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const total = money(properties.reduce((s, p) => s + amount(p), 0));

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await onSave({ ...form, period: month, items: properties.map((p) => ({ property_id: p.id, amount: amount(p) })) });
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <Modal title={`${title} ${properties.length} ${properties.length === 1 ? 'property' : 'properties'}`} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <p className="muted small">{text(monthLabel(month))}</p>
        <ul className="bulk-list">
          {properties.map((p) => (
            <li key={p.id}>
              <span>
                <span className="strong">{p.name}</span>
                <span className="muted small">{[p.tenant_name, about(p)].filter(Boolean).join(' · ')}</span>
              </span>
              <span className="strong">{money(amount(p))}</span>
            </li>
          ))}
        </ul>
        <p className="bulk-total">
          Total <strong>{total}</strong>
        </p>
        <div className="row">
          <label>
            {dateLabel}
            <input required type="date" value={form[dateField]} onChange={set(dateField)} />
          </label>
          <label>
            Method
            <select value={form.method} onChange={set('method')}>
              {PAYMENT_METHODS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          Note
          <input value={form.note} onChange={set('note')} placeholder="Optional" />
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={`btn ${style}`} disabled={saving}>
            {saving ? 'Saving…' : `${save} ${total}`}
          </button>
        </div>
      </form>
    </Modal>
  );
}
