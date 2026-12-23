import { useState } from 'react';
import Modal from './Modal.jsx';
import { money } from '../utils.js';

// Adds to the petty cash left in a month. left: what is left now
export default function PettyCashForm({ monthName, left, onSave, onClose }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const added = Number(value) > 0 ? Math.round(Number(value) * 100) / 100 : 0;

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await onSave(added);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <Modal title={`Add petty cash for ${monthName}`} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <label>
          Amount to add
          <input required autoFocus type="number" min="0.01" step="0.01" value={value} onChange={(e) => setValue(e.target.value)} />
        </label>
        <p className="hint small">
          {money(left)} left + {money(added)} = <strong>{money(Math.round((left + added) * 100) / 100)}</strong> petty cash. What was used counts from ৳0 again. Taken from the rent received.
        </p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving || !added}>
            {saving ? 'Adding…' : 'Add'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
