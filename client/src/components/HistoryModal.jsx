import { useEffect, useState } from 'react';
import Modal from './Modal.jsx';
import ConfirmModal from './ConfirmModal.jsx';
import PaymentForm from './PaymentForm.jsx';
import ReceiveForm from './ReceiveForm.jsx';
import { LogModal } from './ActivityList.jsx';
import { api } from '../api.js';
import { collectedBy, collectorName, dateAndTime, money, monthLabel } from '../utils.js';

// A tab for each state a payment can be in. on/by/method/note: the fields of the step that brought it there.
// at: when that was saved. edit: the button for the next step or a change; ask/effect: what Cancel does.
const TABS = [
  { status: 'collected', label: 'Collected', date: 'Paid on', on: 'paid_on', at: 'created_at', by: 'collected_by', byLabel: 'Collected by', method: 'method', note: 'note',
    edit: 'Change', ask: 'Cancel this collection?', effect: 'will be deleted, and this rent becomes due again.' },
  { status: 'pending', label: 'Pending', date: 'Sent on', on: 'sent_on', at: 'sent_at', by: 'sent_by', byLabel: 'Sent by', method: 'sent_method', note: 'sent_note',
    edit: 'Receive', ask: 'Cancel the sending?', effect: 'goes back to Collected. The date, method and note of sending are removed.' },
  { status: 'received', label: 'Received', date: 'Received on', on: 'received_on', at: 'received_at', by: 'received_by', byLabel: 'Received by', method: 'received_method', note: 'received_note',
    ask: 'Cancel the receiving?', effect: 'goes back to Pending. The date, method and note of receiving are removed.' },
];

export default function HistoryModal({ isAdmin, property, onClose, onChanged, username }) {
  const [payments, setPayments] = useState(null);
  const [tab, setTab] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null); // the payment to change, or to receive when it is pending
  const [cancelling, setCancelling] = useState(null);
  const [logOf, setLogOf] = useState(null);

  useEffect(() => {
    api.listPayments(property.id).then(setPayments).catch((e) => setError(e.message));
  }, [property.id]);

  const reload = async () => {
    const [list] = await Promise.all([api.listPayments(property.id), onChanged()]);
    setPayments(list);
  };

  // What the Cancel button does depends on the tab, see TABS
  async function cancel() {
    try {
      if (cancelling.status === 'collected') await api.deletePayment(cancelling.id);
      else await api.cancelStep(cancelling.id, cancelling.status);
    } finally {
      await reload(); // also when refused: the list was out of date
    }
    setCancelling(null);
  }

  async function save(data) {
    if (editing.status === 'pending') await api.receivePayment(editing.id, data);
    else await api.updatePayment(editing.id, data);
    await reload();
    setEditing(null);
  }

  const inTab = (t) => (payments || []).filter((p) => p.status === t.status);
  const shown = tab ?? TABS.find((t) => inTab(t).length) ?? TABS[0]; // opens on the first tab that has something
  const rows = inTab(shown);
  // Coming back from another window shows the same tab
  const open = (set, p) => {
    setTab(shown);
    set(p);
  };
  const total = rows.reduce((s, p) => s + p.amount, 0);

  // These take the place of the history while open; closing them returns to it
  if (editing?.status === 'pending') return <ReceiveForm property={property} payment={editing} onSave={save} onClose={() => setEditing(null)} />;
  if (editing) return <PaymentForm property={property} payment={editing} username={username} onSave={save} onClose={() => setEditing(null)} />;
  if (logOf) {
    return (
      <LogModal type="payment" id={logOf.id} name={`${property.name}, ${monthLabel(logOf.period)}`} onClose={() => setLogOf(null)} />
    );
  }

  return (
    <Modal title={`History · ${property.name}`} onClose={onClose} wide>
      {error && <p className="form-error">{error}</p>}
      {payments && (
        <div className="segmented history-tabs">
          {TABS.map((t) => (
            <button key={t.status} className={t === shown ? 'active' : ''} aria-pressed={t === shown} onClick={() => setTab(t)}>
              {t.label} ({inTab(t).length})
            </button>
          ))}
        </div>
      )}
      {!payments ? (
        <p className="muted">Loading…</p>
      ) : (
        <>
          <div className="table-wrap">
          <table className="table compact stack">
            <thead>
              <tr>
                <th>Month</th>
                <th>{shown.date}</th>
                <th>Method</th>
                <th>{shown.byLabel}</th>
                <th>Note</th>
                <th className="num">Amount</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr className="empty-row">
                  <td colSpan={99}>Nothing {shown.label.toLowerCase()}.</td>
                </tr>
              )}
              {rows.map((p) => (
                <tr key={p.id}>
                  <td className="strong">{monthLabel(p.period)}</td>
                  <td className="nowrap" data-label={shown.date}>{dateAndTime(p[shown.on], p[shown.at])}</td>
                  <td className="capitalize" data-label="Method">{p[shown.method]}</td>
                  <td data-label={shown.byLabel}>
                    <div className={p[shown.by] ? '' : 'muted'}>{collectorName(p[shown.by])}</div>
                    {shown.status !== 'collected' && <div className="muted small cap-first">{collectedBy([p.collected_by])}</div>}
                  </td>
                  <td className="muted" data-label={p[shown.note] ? 'Note' : undefined}>{p[shown.note]}</td>
                  <td className="num" data-label="Amount">{money(p.amount)}</td>
                  <td className="num actions">
                    {shown.edit && (isAdmin || p.status === 'collected') && (
                      <button className="link" onClick={() => open(setEditing, p)}>
                        {shown.edit}
                      </button>
                    )}
                    {isAdmin && (
                      <>
                        <button className="link" onClick={() => open(setLogOf, p)}>
                          Log
                        </button>
                        <button className="link danger" onClick={() => open(setCancelling, p)}>
                          Cancel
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
            Total {shown.label.toLowerCase()}: <strong>{money(total)}</strong>
          </p>
        </>
      )}
      {cancelling && (
        <ConfirmModal title={shown.ask} yes="Yes, cancel it" no="No, keep it" onYes={cancel} onNo={() => setCancelling(null)}>
          <p>
            <strong>{money(cancelling.amount)}</strong> for {monthLabel(cancelling.period)} {shown.effect}
          </p>
        </ConfirmModal>
      )}
    </Modal>
  );
}
