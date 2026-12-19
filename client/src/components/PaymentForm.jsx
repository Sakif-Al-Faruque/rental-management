import { useState } from 'react';
import Modal from './Modal.jsx';
import { money, today } from '../utils.js';

export default function PaymentForm({ property, month, onSave, onClose }) {
  const remaining = Math.max(0, property.monthly_rent - property.paid_amount);
  const [form, setForm] = useState({
    period: month,
    amount: remaining || property.monthly_rent,
    paid_on: today(),
    method: 'cash',
    note: '',
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await onSave({ ...form, amount: Number(form.amount), property_id: property.id });
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <Modal title={`Record payment · ${property.name}`} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <p className="muted">
          {property.tenant_name || 'No tenant'} · Rent {money(property.monthly_rent)} · Paid this month{' '}
          {money(property.paid_amount)}
        </p>
        <div className="row">
          <label>
            For month
            <input required type="month" value={form.period} onChange={set('period')} />
          </label>
          <label>
            Amount
            <input required type="number" min="0.01" step="0.01" value={form.amount} onChange={set('amount')} autoFocus />
          </label>
        </div>
        <div className="row">
          <label>
            Paid on
            <input required type="date" value={form.paid_on} onChange={set('paid_on')} />
          </label>
          <label>
            Method
            <select value={form.method} onChange={set('method')}>
              <option value="cash">Cash</option>
              <option value="bank">Bank transfer</option>
              <option value="mobile">Mobile payment</option>
              <option value="cheque">Cheque</option>
            </select>
          </label>
        </div>
        <label>
          Note
          <input value={form.note} onChange={set('note')} placeholder="Optional" />
        </label>
        {error && <p className="form-error">{error}</p>}
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving…' : 'Save payment'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
