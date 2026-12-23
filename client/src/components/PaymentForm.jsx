import { useState } from 'react';
import Modal from './Modal.jsx';
import { money, monthsDue, PAYMENT_METHODS, payMonth, today } from '../utils.js';

// payment: the payment to edit; leave it out to record a new one for the month
export default function PaymentForm({ property, month, payment, username, onSave, onClose }) {
  const [form, setForm] = useState({
    period: payment?.period ?? (property.due_amount ? payMonth(month) : month),
    amount: payment?.amount ?? (property.due_amount || property.monthly_rent),
    paid_on: payment?.paid_on ?? today(),
    method: payment?.method ?? 'cash',
    note: payment?.note ?? '',
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [making, setMaking] = useState(false);

  // Editing: the summary invoice of this collection can be downloaded again
  async function invoice() {
    setMaking(true);
    setError('');
    try {
      const { downloadCollectionInvoice } = await import('../invoice.js');
      await downloadCollectionInvoice(payment, property, username);
    } catch {
      setError('The invoice could not be made. Please try again.');
    } finally {
      setMaking(false);
    }
  }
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
    <Modal title={`${payment ? 'Edit' : 'Record'} collection · ${property.name}`} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <p className="muted">
          {property.tenant_name || 'No tenant'} · Rent {money(property.monthly_rent)}
          {!payment && <> · Collected this month {money(property.paid_amount)}</>}
        </p>
        {!payment && property.due_amount > 0 && (
          <p>
            Due rent <strong>{money(property.due_amount)}</strong> ({monthsDue(property.due_months)})
          </p>
        )}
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
        {error && <p className="form-error">{error}</p>}
        {payment && (
          <button type="button" className="btn btn-invoice" onClick={invoice} disabled={making}>
            {making ? 'Making invoice…' : '⬇ Download summary invoice (PDF)'}
          </button>
        )}
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving…' : 'Save collection'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
