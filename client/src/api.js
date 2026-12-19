async function request(path, options = {}) {
  const res = await fetch(`/api${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export const api = {
  health: () => request('/health'),
  listProperties: (month) => request(`/properties?month=${month}`),
  createProperty: (p) => request('/properties', { method: 'POST', body: p }),
  updateProperty: (id, p) => request(`/properties/${id}`, { method: 'PUT', body: p }),
  deleteProperty: (id) => request(`/properties/${id}`, { method: 'DELETE' }),
  listPayments: (propertyId) => request(`/properties/${propertyId}/payments`),
  createPayment: (p) => request('/payments', { method: 'POST', body: p }),
  deletePayment: (id) => request(`/payments/${id}`, { method: 'DELETE' }),
  // period: YYYY-MM (month) or YYYY (year)
  listExpenses: (period) => request(`/expenses?period=${period}`),
  expenseSummary: (period) => request(`/expenses/summary?period=${period}`),
  createExpense: (e) => request('/expenses', { method: 'POST', body: e }),
  updateExpense: (id, e) => request(`/expenses/${id}`, { method: 'PUT', body: e }),
  deleteExpense: (id) => request(`/expenses/${id}`, { method: 'DELETE' }),
  pnl: (year) => request(`/reports/pnl?year=${year}`),
};
