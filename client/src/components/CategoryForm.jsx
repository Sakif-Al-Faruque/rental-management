import { useState } from 'react';
import Modal from './Modal.jsx';
import { builtInCategories } from '../utils.js';

// Adds an expense category, or changes one: pick it in the list. A built-in one becomes an added one in its place.
// added: the ones that were added before, [{ name, petty_cash, replaces }]. onSave(category, oldName) gets oldName
// (the key of a built-in one) when changing one.
export default function CategoryForm({ added, onSave, onClose }) {
  const [editing, setEditing] = useState(null); // { key, name, petty_cash } being changed; null when adding a new one
  const [name, setName] = useState('');
  const [pettyCash, setPettyCash] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  function pick(category) {
    setEditing(category);
    setName(category ? category.name : '');
    setPettyCash(category ? category.petty_cash : true);
    setError('');
  }

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await onSave({ name, petty_cash: pettyCash }, editing?.key);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <Modal title={editing ? 'Edit expense category' : 'Add expense category'} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <div>
          <p className="hint small">Categories you have now · pick one to edit it</p>
          <ul className="category-picker">
            {[...added.map((c) => ({ key: c.name, name: c.name, petty_cash: c.petty_cash })), ...builtInCategories(added).map(([key, name]) => ({ key, name, petty_cash: true, builtIn: true }))].map((c) =>
              c.key === 'withdrawal' ? (
                <li key={c.key}>
                  <span className="category-item built-in">
                    {c.name}
                    <span className="muted small">built in · can't be edited</span>
                  </span>
                </li>
              ) : (
                <li key={c.key}>
                  <button type="button" className={`category-item ${editing?.key === c.key ? 'active' : ''}`} aria-pressed={editing?.key === c.key} onClick={() => pick(editing?.key === c.key ? null : c)}>
                    {c.name}
                    <span className="muted small">{c.builtIn ? 'built in' : c.petty_cash ? 'petty cash' : 'no petty cash'} · Edit</span>
                  </button>
                </li>
              )
            )}
          </ul>
        </div>
        <label>
          Category name
          <input required autoFocus maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Security guard" />
        </label>
        {editing && name.trim() !== editing.name && <p className="hint small">Its expenses get the new name too.</p>}
        <label className="check-row">
          <input type="checkbox" checked={pettyCash} onChange={(e) => setPettyCash(e.target.checked)} />
          <span>
            Petty cash can be used
            <span className="hint small"> · {pettyCash ? 'its requests get a "Cash" button' : 'its requests get no "Cash" button'}</span>
          </span>
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="button" className="btn" onClick={editing ? () => pick(null) : onClose}>
            {editing ? 'Add a new one instead' : 'Cancel'}
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving…' : editing ? 'Save changes' : 'Add category'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
