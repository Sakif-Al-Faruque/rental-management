import { useState } from 'react';
import Modal from './Modal.jsx';
import { CATEGORY_LABEL, money } from '../utils.js';

// Confirms several pending requests, all together or not at all
export default function BulkExpenseConfirm({ expenses, onSave, onClose }) {
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const total = money(expenses.reduce((s, e) => s + e.amount, 0));

  async function save() {
    setSaving(true);
    setError('');
    try {
      await onSave(expenses.map(({ id, amount }) => ({ id, amount })));
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <Modal title={`Confirm ${expenses.length} ${expenses.length === 1 ? 'expense' : 'expenses'}`} onClose={() => !saving && onClose()}>
      <div className="form">
        <ul className="bulk-list">
          {expenses.map((e) => (
            <li key={e.id}>
              <span>
                <span className="strong">{e.description}</span>
                <span className="muted small">{[e.property_name ?? 'General', CATEGORY_LABEL[e.category] || e.category, e.spent_on].join(' · ')}</span>
              </span>
              <span className="strong">{money(e.amount)}</span>
            </li>
          ))}
        </ul>
        <p className="bulk-total">
          Total <strong>{total}</strong>
        </p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn btn-receive" onClick={save} disabled={saving}>
            {saving ? 'Saving…' : `Confirm ${total}`}
          </button>
        </div>
      </div>
    </Modal>
  );
}
