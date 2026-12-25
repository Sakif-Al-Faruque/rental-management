import { useState } from 'react';
import Modal from './Modal.jsx';
import ConfirmModal from './ConfirmModal.jsx';
import { api } from '../api.js';
import { currentMonth, LOCATIONS, money, monthLabel } from '../utils.js';
import TenantFields, { newTenant, tenantValues } from './TenantFields.jsx';

const EMPTY = {
  name: '',
  type: 'apartment',
  location: '',
  address: '',
  monthly_rent: '',
  due_day: 5,
  notes: '',
};

// staffLocation: a staff member's own location, the only one they can add properties in.
// month: the month on the Rent page. The form shows that month's rent; a new rent applies from rentFrom on.
export default function PropertyForm({ property, month = currentMonth(), onSave, onClose, onTenantChanged, staffLocation = null }) {
  // A property that already has a location keeps it; otherwise staff get their own
  const fixedLocation = staffLocation ? property?.location || staffLocation : null;
  const [form, setForm] = useState(() => ({
    ...(property ? Object.fromEntries(Object.keys(EMPTY).map((k) => [k, property[k] ?? ''])) : EMPTY),
    ...(fixedLocation ? { location: fixedLocation } : {}),
  }));
  const [current, setCurrent] = useState(property?.tenant ?? null); // the saved tenant, if there is one
  const [occupied, setOccupied] = useState(Boolean(current));
  const [tenant, setTenant] = useState(() => (current ? tenantValues(current) : newTenant()));
  const [archived, setArchived] = useState('');
  const [asking, setAsking] = useState(null); // what to do once archiving the tenant is confirmed
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [rentFrom, setRentFrom] = useState(month);
  const rentChanged = Boolean(property) && form.monthly_rent !== '' && Number(form.monthly_rent) !== Number(property.monthly_rent);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const changeTenant = (values) => setTenant((t) => ({ ...t, ...(typeof values === 'function' ? values(t) : values) }));

  // Saved at once, so the previous tenant is safe whatever happens to the rest of the form
  async function archiveTenant() {
    await api.archiveTenant(property.id, current.id);
    setArchived(current.name);
    setCurrent(null);
    setTenant(newTenant());
    setAsking(null);
    onTenantChanged();
  }

  const save = () =>
    onSave({
      ...form,
      monthly_rent: Number(form.monthly_rent),
      ...(property && { rent_from: rentChanged ? rentFrom : month }), // unchanged: the rent of the month on screen
      due_day: Number(form.due_day),
      tenant: occupied ? { ...tenant, id: current?.id } : null,
    });

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (!occupied && current) return setAsking(() => save); // saving as vacant archives the tenant too
    setSaving(true);
    try {
      await save();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  const hasDeed = Boolean(current?.deed_file || tenant.files.deed);

  return (
    <>
      <Modal title={property ? `Edit ${property.name}` : 'Add property'} onClose={onClose}>
        <form onSubmit={submit} className="form">
          <p className="hint small">
            {property?.code ? <>Property ID: <span className="code">{property.code}</span></> : 'The property ID is made automatically when you save.'}
          </p>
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
            Location
            <select required value={form.location} onChange={set('location')} disabled={Boolean(fixedLocation)} title={fixedLocation ? 'Staff add properties only in their own location' : undefined}>
              <option value="" disabled>
                Choose a location
              </option>
              {LOCATIONS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            {fixedLocation && <span className="hint small">Staff add properties only in their own location</span>}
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
          {property && <p className="hint small">Rent of {monthLabel(month)}. The rent can differ from month to month.</p>}
          {rentChanged && (
            <label>
              Rent applies from
              <input required type="month" value={rentFrom} onChange={(e) => e.target.value && setRentFrom(e.target.value)} />
              <span className="hint small">
                {money(Number(form.monthly_rent))} from {monthLabel(rentFrom)} until the next rent change. The due rent of those months changes with it.
              </span>
            </label>
          )}
          <div className="occupancy">
            <span className={occupied ? 'muted' : 'strong'}>Vacant</span>
            <button
              type="button"
              role="switch"
              className="switch"
              aria-checked={occupied}
              aria-label="Occupied"
              onClick={() => setOccupied(!occupied)}
            />
            <span className={occupied ? 'strong' : 'muted'}>Occupied</span>
          </div>
          {archived && !current && (
            <p className="form-success" role="status">
              {archived} is archived and the property is now vacant.{occupied && ' Enter the new tenant below, or close the form to leave it vacant.'}
            </p>
          )}
          {!occupied && current && <p className="hint small">{current.name} will be moved to past tenants when you save.</p>}
          {occupied && (
            <fieldset className="tenant-fields">
              <legend>Tenant</legend>
              {current && (
                <button type="button" className="btn btn-danger" onClick={() => setAsking(() => archiveTenant)} disabled={saving}>
                  Archive tenant and add a new one
                </button>
              )}
              <TenantFields key={current?.id ?? 'new'} value={tenant} shop={form.type === 'shop'} saved={current} onChange={changeTenant} />
            </fieldset>
          )}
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
      {asking && (
        <ConfirmModal
          title={`Archive ${current.name}?`}
          yes={hasDeed ? 'Yes, delete and archive' : 'Yes, archive'}
          no="No, cancel"
          onYes={asking}
          onNo={() => setAsking(null)}
        >
          {hasDeed && (
            <p className="warning">
              Archiving the tenant will delete the agreement PDF, and you will have to upload the agreement again. This cannot be undone.
            </p>
          )}
          <p>{current.name} will be kept in the list of past tenants.</p>
        </ConfirmModal>
      )}
    </>
  );
}
