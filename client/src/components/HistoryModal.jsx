import { useEffect, useState } from 'react';
import Modal from './Modal.jsx';
import PaymentForm from './PaymentForm.jsx';
import { LogModal } from './ActivityList.jsx';
import { api } from '../api.js';
import { money, monthLabel } from '../utils.js';

export default function HistoryModal({ isAdmin, property, onClose, onChanged }) {
  const [payments, setPayments] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [logOf, setLogOf] = useState(null);

  useEffect(() => {
    api.listPayments(property.id).then(setPayments).catch((e) => setError(e.message));
  }, [property.id]);

  async function remove(p) {
    if (!confirm(`Delete payment of ${money(p.amount)} for ${monthLabel(p.period)}?`)) return;
    try {
      await api.deletePayment(p.id);
      setPayments((list) => list.filter((x) => x.id !== p.id));
      onChanged();
    } catch (e) {
      setError(e.message);
    }
  }

  async function save(data) {
    await api.updatePayment(editing.id, data);
    setPayments(await api.listPayments(property.id));
    setEditing(null);
    onChanged();
  }

  const total = (payments || []).reduce((s, p) => s + p.amount, 0);

  // These take the place of the history while open; closing them returns to it
  if (editing) return <PaymentForm property={property} payment={editing} onSave={save} onClose={() => setEditing(null)} />;
  if (logOf) {
    return (
      <LogModal type="payment" id={logOf.id} name={`${property.name}, ${monthLabel(logOf.period)}`} onClose={() => setLogOf(null)} />
    );
  }

  return (
    <Modal title={`Payment history · ${property.name}`} onClose={onClose} wide>
      {error && <p className="form-error">{error}</p>}
      {!payments ? (
        <p className="muted">Loading…</p>
      ) : payments.length === 0 ? (
        <p className="empty">No payments recorded yet.</p>
      ) : (
        <>
          <div className="table-wrap">
          <table className="table compact stack">
            <thead>
              <tr>
                <th>Month</th>
                <th>Paid on</th>
                <th>Method</th>
                <th>Note</th>
                <th className="num">Amount</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id}>
                  <td className="strong">{monthLabel(p.period)}</td>
                  <td data-label="Paid on">{p.paid_on}</td>
                  <td className="capitalize" data-label="Method">{p.method}</td>
                  <td className="muted" data-label={p.note ? 'Note' : undefined}>{p.note}</td>
                  <td className="num" data-label="Amount">{money(p.amount)}</td>
                  <td className="num actions">
                    <button className="link" onClick={() => setEditing(p)}>
                      Edit
                    </button>
                    {isAdmin && (
                      <>
                        <button className="link" onClick={() => setLogOf(p)}>
                          Log
                        </button>
                        <button className="link danger" onClick={() => remove(p)}>
                          Delete
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          <p className="history-total">
            Total received: <strong>{money(total)}</strong>
          </p>
        </>
      )}
    </Modal>
  );
}
