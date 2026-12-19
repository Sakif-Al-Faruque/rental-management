import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { CATEGORY_LABEL, money } from '../utils.js';
import Modal from './Modal.jsx';

export const ACTIONS = { create: 'Added', read: 'Viewed', update: 'Edited', delete: 'Deleted' };
const PAYMENT_ACTIONS = { create: 'Rent paid', read: 'Viewed', update: 'Payment edited', delete: 'Payment deleted' };
export const RECORD_TYPES = { property: 'Property', payment: 'Payment', expense: 'Expense' };

const FIELDS = {
  name: 'Name',
  type: 'Type',
  address: 'Address',
  monthly_rent: 'Rent',
  due_day: 'Due day',
  tenant_name: 'Tenant',
  tenant_phone: 'Tenant phone',
  notes: 'Notes',
  property_name: 'Property',
  period: 'Month',
  amount: 'Amount',
  paid_on: 'Paid on',
  method: 'Method',
  note: 'Note',
  category: 'Category',
  spent_on: 'Date',
  description: 'Description',
  vendor: 'Vendor',
};

function show(field, value) {
  if (value === null || value === '') return 'empty';
  if (field === 'amount' || field === 'monthly_rent') return money(value);
  return field === 'category' ? CATEGORY_LABEL[value] || value : String(value);
}

// Edits show old → new; additions and deletions show the values the row had
function Changes({ entry }) {
  return Object.entries(entry.changes).map(([field, [before, after]]) => (
    <div key={field}>
      <span className="muted">{FIELDS[field] || field}:</span>{' '}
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
                  <span className={`badge log-${e.action}`}>{(e.record_type === 'payment' ? PAYMENT_ACTIONS : ACTIONS)[e.action]}</span>
                </td>
                {showRecord && (
                  <td data-label="Record">
                    {e.label}
                    <div className="muted small">
                      {RECORD_TYPES[e.record_type]} #{e.record_id}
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
