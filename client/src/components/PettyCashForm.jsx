import { useState } from 'react';
import Modal from './Modal.jsx';

// Sets the petty cash of a month and the ones after it. amount: what it is now, null if it was never set
export default function PettyCashForm({ monthName, amount, onSave, onClose }) {
  const [value, setValue] = useState(amount ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await onSave(Number(value));
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <Modal title={`Petty cash for ${monthName}`} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <label>
          Amount
          <input required autoFocus type="number" min="0" step="0.01" value={value} onChange={(e) => setValue(e.target.value)} />
        </label>
        <p className="hint small">Taken from the rent received, every month from {monthName} on until you change it.</p>
        {error && <p className="form-error" role="alert">{error}</p>}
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
