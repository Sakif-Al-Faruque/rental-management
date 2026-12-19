import { useEffect, useState } from 'react';
import Modal from './Modal.jsx';
import { api } from '../api.js';
import { money, monthLabel } from '../utils.js';

export default function HistoryModal({ property, onClose, onChanged }) {
  const [payments, setPayments] = useState(null);
  const [error, setError] = useState('');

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

  const total = (payments || []).reduce((s, p) => s + p.amount, 0);

  return (
    <Modal title={`Payment history · ${property.name}`} onClose={onClose} wide>
      {error && <p className="form-error">{error}</p>}
      {!payments ? (
        <p className="muted">Loading…</p>
      ) : payments.length === 0 ? (
        <p className="empty">No payments recorded yet.</p>
      ) : (
        <>
          <table className="table compact">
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
                  <td>{monthLabel(p.period)}</td>
                  <td>{p.paid_on}</td>
                  <td className="capitalize">{p.method}</td>
                  <td className="muted">{p.note}</td>
                  <td className="num">{money(p.amount)}</td>
                  <td className="num">
                    <button className="link danger" onClick={() => remove(p)}>
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="history-total">
            Total received: <strong>{money(total)}</strong>
          </p>
        </>
      )}
    </Modal>
  );
}
