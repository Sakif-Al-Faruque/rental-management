import { useEffect, useState } from 'react';
import { api } from '../api.js';
import ActivityList, { ACTIONS, RECORD_TYPES } from '../components/ActivityList.jsx';

// Admin only: App.jsx hides this page from staff, and the server refuses their requests
export default function ActivityPage() {
  const [filters, setFilters] = useState({ user_id: '', action: '', type: '' });
  const [users, setUsers] = useState([]);
  const set = (k) => (e) => setFilters({ ...filters, [k]: e.target.value });

  useEffect(() => {
    api.listActivityUsers().then(setUsers).catch(() => {}); // the list below reports connection problems
  }, []);

  return (
    <>
      <header className="page-header">
        <div>
          <h1>Activity log</h1>
          <p className="muted">
            Everything done in the app: logins and logouts, every record added, viewed, edited or deleted, rent collections, expense requests, categories, petty cash, staff accounts and data exports, imports and resets. Repeat views by the same person within an hour are logged once.
          </p>
        </div>
      </header>

      <section className="panel">
        <div className="toolbar">
          <select aria-label="Person" value={filters.user_id} onChange={set('user_id')}>
            <option value="">Everyone</option>
            {users.map((u) => (
              <option key={u.user_id} value={u.user_id}>
                {u.username}
              </option>
            ))}
          </select>
          <select aria-label="Action" value={filters.action} onChange={set('action')}>
            <option value="">All actions</option>
            {Object.entries(ACTIONS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <select aria-label="Record type" value={filters.type} onChange={set('type')}>
            <option value="">All records</option>
            {Object.entries(RECORD_TYPES).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <ActivityList filters={filters} showRecord />
      </section>
    </>
  );
}
