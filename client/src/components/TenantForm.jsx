import { useState } from 'react';
import Modal from './Modal.jsx';
import TenantFields, { tenantValues } from './TenantFields.jsx';

// Corrects the details of a current or past tenant
export default function TenantForm({ tenant, onSave, onClose }) {
  const [form, setForm] = useState(() => tenantValues(tenant));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await onSave(form);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <Modal title={`Edit ${tenant.name}`} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <TenantFields value={form} shop={tenant.property_type === 'shop'} saved={tenant} onChange={(values) => setForm((f) => ({ ...f, ...(typeof values === 'function' ? values(f) : values) }))} />
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving…' : 'Update tenant'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
