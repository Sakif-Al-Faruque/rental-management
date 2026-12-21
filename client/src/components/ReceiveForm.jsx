import { useState } from 'react';
import Modal from './Modal.jsx';
import { collectorName, money, monthLabel, PAYMENT_METHODS, today } from '../utils.js';

// Confirms that one sent collection has arrived. What was sent can't be changed here.
export default function ReceiveForm({ property, payment, onSave, onClose }) {
  const [form, setForm] = useState({ on: today(), method: payment.sent_method ?? 'cash', note: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await onSave({ ...form, amount: payment.amount });
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <Modal title="Please confirm sent amount" onClose={onClose}>
      <form onSubmit={submit} className="form">
        <p className="muted">
          {property.name} · Sent by {collectorName(payment.sent_by)} on {payment.sent_on}
          {payment.sent_note && <> · {payment.sent_note}</>}
        </p>
        <div className="row">
          <label>
            For month
            <input readOnly value={monthLabel(payment.period)} />
          </label>
          <label>
            Amount
            <input readOnly value={money(payment.amount)} />
          </label>
        </div>
        <div className="row">
          <label>
            Received on
            <input required type="date" value={form.on} onChange={set('on')} />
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
          <button type="submit" className="btn btn-receive" disabled={saving}>
            {saving ? 'Saving…' : 'Received'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
