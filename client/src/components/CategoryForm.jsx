import { useState } from 'react';
import Modal from './Modal.jsx';
import { EXPENSE_CATEGORIES } from '../utils.js';

// Adds an expense category. added: the ones that were added before, [{ name, petty_cash }]
export default function CategoryForm({ added, onSave, onClose }) {
  const [name, setName] = useState('');
  const [pettyCash, setPettyCash] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await onSave({ name, petty_cash: pettyCash });
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <Modal title="Add expense category" onClose={onClose}>
      <form onSubmit={submit} className="form">
        <label>
          Category name
          <input required autoFocus maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Security guard" />
        </label>
        <div className="switch-row">
          <div>
            <div className="strong" id="petty-cash-label">Petty cash can be used</div>
            <p className="hint small">{pettyCash ? 'Its requests get a "Cash" button.' : 'Its requests get no "Cash" button.'}</p>
          </div>
          <button type="button" role="switch" className="switch" aria-labelledby="petty-cash-label" aria-checked={pettyCash} onClick={() => setPettyCash(!pettyCash)} />
        </div>
        <div>
          <p className="hint small">Categories you have now</p>
          <div className="category-list">
            {[...EXPENSE_CATEGORIES.map(([, label]) => label), ...added.map((c) => (c.petty_cash ? c.name : `${c.name} (no petty cash)`))].map((label) => (
              <span key={label} className="badge category">{label}</span>
            ))}
          </div>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving…' : 'Add category'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
