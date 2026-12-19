import { useState } from 'react';
import { api } from '../api.js';
import Modal from './Modal.jsx';
import { PasswordInput } from './UserFields.jsx';

// The admin sets a new password for a staff member who forgot theirs
export default function PasswordModal({ user, onSaved, onClose }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await api.setStaffPassword(user.id, password);
      onSaved();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <Modal title={`New password · ${user.username}`} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <p className="muted">{user.username} will be logged out and must use the new password.</p>
        <label>
          New password <span className="hint">(at least 8 characters)</span>
          <PasswordInput isNew value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving…' : 'Save password'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
