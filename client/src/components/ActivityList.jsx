import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { CATEGORY_LABEL, LOCATION_LABEL, money, monthLabel } from '../utils.js';
import Modal from './Modal.jsx';

export const ACTIONS = { create: 'Added', read: 'Viewed', update: 'Edited', delete: 'Deleted', login: 'Logged in', logout: 'Logged out', failed: 'Wrong password', import: 'Imported data', reset: 'Deleted all data', sample: 'Loaded sample data', export: 'Exported data', password: 'Password changed' };
const TENANT_ACTIONS = { create: 'Tenant added', read: 'Viewed', update: 'Tenant edited', delete: 'Tenant deleted' };
const PAYMENT_ACTIONS = { create: 'Rent paid', read: 'Viewed', update: 'Payment edited', delete: 'Payment deleted' };
const STATUS_ACTIONS = {
  'collected,pending': 'Collection sent',
  'pending,received': 'Collection received',
  'pending,collected': 'Sending cancelled',
  'received,pending': 'Receiving cancelled',
};
const EXPENSE_STATUS_ACTIONS = { confirmed: 'Expense confirmed', later: 'Put off until later' }; // by new status
export const RECORD_TYPES = { property: 'Property', tenant: 'Tenant', payment: 'Payment', expense: 'Expense', category: 'Expense category', petty_cash: 'Petty cash', staff: 'Staff account', account: 'Login & data' };

const FIELDS = {
  code: 'Property ID',
  name: 'Name',
  type: 'Type',
  location: 'Location',
  address: 'Address',
  monthly_rent: 'Rent',
  rent_from: 'Rent of a month',
  due_day: 'Due day',
  tenant_name: 'Tenant',
  tenant_phone: 'Tenant phone',
  nid: 'NID number',
  passport: 'Passport number',
  nid_file: 'NID picture',
  passport_file: 'Passport picture',
  deed_file: 'Rental deed',
  phone: 'Phone',
  family_members: 'Family members',
  company_name: 'Company name',
  company_type: 'Company type',
  onboarded_on: 'Onboarded',
  advance_rent: 'Advance rent',
  left_on: 'Left',
  notes: 'Notes',
  property_name: 'Property',
  period: 'Month',
  amount: 'Amount',
  paid_on: 'Paid on',
  method: 'Method',
  note: 'Note',
  status: 'Status',
  sent_on: 'Sent on',
  sent_method: 'Sending method',
  sent_note: 'Note on sending',
  received_on: 'Received on',
  received_method: 'Receiving method',
  received_note: 'Note on receiving',
  category: 'Category',
  spent_on: 'Date',
  description: 'Description',
  vendor: 'Vendor',
  petty_cash: 'Petty cash',
  memo_file: 'Cash memo',
  ip: 'IP address',
  file_made: 'File made',
  rows: 'Rows',
  device: 'Device',
  added: 'Added',
  email: 'Email',
};

function show(field, value) {
  if (field === 'petty_cash') return value ? 'yes' : 'no';
  if (field === 'rent_from' && value) {
    const [month, amount] = String(value).split(': '); // "2026-10: 20000"
    return `${monthLabel(month)}: ${money(Number(amount))}`;
  }
  if (value === null || value === '') return 'empty';
  if (['amount', 'monthly_rent', 'advance_rent', 'added'].includes(field)) return money(value);
  if (field === 'location') return LOCATION_LABEL[value] || value;
  return field === 'category' ? CATEGORY_LABEL[value] || value : String(value);
}

function actionLabel({ record_type, action, changes }) {
  if (record_type === 'tenant') return action === 'update' && changes.left_on ? 'Tenant archived' : TENANT_ACTIONS[action];
  if (record_type === 'payment' && action === 'update' && changes.status) return STATUS_ACTIONS[changes.status.join()];
  if (record_type === 'expense' && action === 'update' && changes.status) return EXPENSE_STATUS_ACTIONS[changes.status[1]];
  return (record_type === 'payment' ? PAYMENT_ACTIONS : ACTIONS)[action];
}

// Edits show old → new; additions and deletions show the values the row had
function Changes({ entry }) {
  return Object.entries(entry.changes).map(([field, [before, after]]) => (
    <div key={field}>
      <span className="muted">{entry.record_type === 'account' && field === 'address' ? 'IP address' : FIELDS[field] || field}:</span>{' '}
      {entry.action === 'update' ? `${show(field, before)} → ${show(field, after)}` : show(field, after ?? before)}
    </div>
  ));
}

/** Log entries, newest first. filters: { type, id, user_id, action }, all optional. */
export default function ActivityList({ filters, showRecord = false }) {
  const key = new URLSearchParams(Object.entries(filters).filter(([, v]) => v)).toString();
  const [log, setLog] = useState(null); // { key, entries, more }
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false; // a newer filter was chosen before this answer arrived
    setError('');
    api
      .listActivity(key)
      .then((data) => !cancelled && setLog({ key, ...data }))
      .catch((e) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [key]);

  async function loadMore() {
    setBusy(true);
    try {
      const data = await api.listActivity(`${key}&before=${log.entries.at(-1).id}`);
      setLog((cur) => (cur.key === key ? { key, entries: [...cur.entries, ...data.entries], more: data.more } : cur));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (error) return <p className="form-error log-error" role="alert">{error}</p>;
  if (!log) return <p className="empty">Loading…</p>;
  if (!log.entries.length) return <p className="empty">Nothing logged yet.</p>;

  return (
    <>
      <div className="table-wrap">
        <table className="table compact log stack">
          <thead>
            <tr>
              <th>When</th>
              <th>Who</th>
              <th>Action</th>
              {showRecord && <th>Record</th>}
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            {log.entries.map((e) => (
              <tr key={e.id}>
                <td className="nowrap" data-label="When">{new Date(e.created_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</td>
                <td data-label="Who">
                  {e.username}
                  <div className="muted small">{e.role === 'admin' ? 'Admin' : 'Staff'}</div>
                </td>
                <td data-label="Action">
                  <span className={`badge log-${e.action}`}>{actionLabel(e)}</span>
                </td>
                {showRecord && (
                  <td data-label="Record">
                    {e.label}
                    <div className="muted small">
                      {e.record_type === 'account' ? `${e.role === 'admin' ? 'Admin' : 'Staff'} account` : ['category', 'petty_cash'].includes(e.record_type) ? RECORD_TYPES[e.record_type] : `${RECORD_TYPES[e.record_type] ?? e.record_type} #${e.record_id}`}
                    </div>
                  </td>
                )}
                <td className="small" data-label={Object.keys(e.changes).length ? 'Details' : undefined}>
                  <Changes entry={e} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {log.more && (
        <p className="log-more">
          <button className="btn" onClick={loadMore} disabled={busy}>
            {busy ? 'Loading…' : 'Show older entries'}
          </button>
        </p>
      )}
    </>
  );
}

// The log of one row
export function LogModal({ type, id, name, onClose }) {
  return (
    <Modal title={`Log · ${name}`} onClose={onClose} wide>
      <ActivityList filters={{ type, id }} />
    </Modal>
  );
}
