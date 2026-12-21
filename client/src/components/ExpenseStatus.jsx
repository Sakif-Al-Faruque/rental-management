import { EXPENSE_STATUSES } from '../utils.js';

export default function ExpenseStatus({ status, pettyCash }) {
  const [, label, style] = EXPENSE_STATUSES.find(([value]) => value === status) ?? [];
  if (!label) return <span className="muted">—</span>;
  return (
    <div>
      <span className={`badge ${style} nowrap`}>{label}</span>
      {pettyCash && <div className="petty-note">petty cash</div>}
    </div>
  );
}
