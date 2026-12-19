import { useState } from 'react';
import Modal from './Modal.jsx';

const EMPTY = {
  name: '',
  type: 'apartment',
  address: '',
  monthly_rent: '',
  due_day: 5,
  tenant_name: '',
  tenant_phone: '',
  notes: '',
};

export default function PropertyForm({ property, onSave, onClose }) {
  const [form, setForm] = useState(() => {
    if (!property) return EMPTY;
    const f = { ...EMPTY };
    for (const k of Object.keys(EMPTY)) f[k] = property[k] ?? '';
    return f;
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await onSave({ ...form, monthly_rent: Number(form.monthly_rent), due_day: Number(form.due_day) });
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <Modal title={property ? `Edit ${property.name}` : 'Add property'} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <div className="type-toggle">
          {['apartment', 'shop'].map((t) => (
            <button
              type="button"
              key={t}
              className={form.type === t ? 'active' : ''}
              onClick={() => setForm({ ...form, type: t })}
            >
              {t === 'apartment' ? '🏠 Apartment' : '🏪 Shop'}
            </button>
          ))}
        </div>
        <label>
          Name / unit no.
          <input required value={form.name} onChange={set('name')} placeholder="e.g. Apartment 4B" autoFocus />
        </label>
        <label>
          Address
          <input value={form.address} onChange={set('address')} placeholder="Street, building, floor" />
        </label>
        <div className="row">
          <label>
            Monthly rent
            <input required type="number" min="0" step="0.01" value={form.monthly_rent} onChange={set('monthly_rent')} />
          </label>
          <label>
            Due day of month
            <input required type="number" min="1" max="28" value={form.due_day} onChange={set('due_day')} />
          </label>
        </div>
        <div className="row">
          <label>
            Tenant name <span className="hint">(empty = vacant)</span>
            <input value={form.tenant_name} onChange={set('tenant_name')} />
          </label>
          <label>
            Tenant phone
            <input value={form.tenant_phone} onChange={set('tenant_phone')} />
          </label>
        </div>
        <label>
          Notes
          <textarea rows="2" value={form.notes} onChange={set('notes')} />
        </label>
        {error && <p className="form-error">{error}</p>}
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
