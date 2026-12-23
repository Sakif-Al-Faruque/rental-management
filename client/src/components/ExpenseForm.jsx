import { useState } from 'react';
import Modal from './Modal.jsx';
import PdfUpload from './PdfUpload.jsx';
import PropertyOptions from './PropertyOptions.jsx';
import { EXPENSE_CATEGORIES, builtInCategories, today } from '../utils.js';

// Requests a new expense, or modifies one
export default function ExpenseForm({ expense, properties, categories, defaultPropertyId, onSave, onClose }) {
  const [form, setForm] = useState(() => ({
    property_id: expense ? (expense.property_id ?? '') : (defaultPropertyId ?? ''),
    category: expense?.category ?? 'maintenance',
    amount: expense?.amount ?? '',
    spent_on: expense?.spent_on ?? today(),
    description: expense?.description ?? '',
    vendor: expense?.vendor ?? '',
  }));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await onSave({
        ...form,
        property_id: form.property_id === '' ? null : Number(form.property_id),
        amount: Number(form.amount),
      });
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <Modal title={expense ? 'Modify request' : 'Request expense'} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <label>
          Property
          <select value={form.property_id} onChange={set('property_id')}>
            <option value="">General / whole building</option>
            <PropertyOptions properties={properties} />
          </select>
        </label>
        <label>
          Description
          <input required value={form.description} onChange={set('description')} placeholder="e.g. Fixed leaking tap" autoFocus />
        </label>
        <div className="row">
          <label>
            Category
            <select value={form.category} onChange={set('category')}>
              {builtInCategories(categories).filter(([value]) => value !== 'withdrawal' || expense?.category === value).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
              {categories.map(({ name }) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          <label>
            Amount
            <input required type="number" min="0.01" step="0.01" value={form.amount} onChange={set('amount')} />
          </label>
        </div>
        <div className="row">
          <label>
            Date
            <input required type="date" value={form.spent_on} onChange={set('spent_on')} />
          </label>
          <label>
            Paid to (vendor)
            <input value={form.vendor} onChange={set('vendor')} placeholder="Optional" />
          </label>
        </div>
        <PdfUpload
          label="Cash memo"
          noun="cash memo"
          hint={expense?.memo_file ? 'A cash memo is saved already. A new one takes its place.' : 'Saved as one PDF of at most 1 MB.'}
          onChange={(memo) => setForm((f) => ({ ...f, memo }))}
        />
        {error && <p className="form-error">{error}</p>}
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving…' : expense ? 'Modify request' : 'Request expense'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
