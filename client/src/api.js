async function request(path, options = {}) {
  const res = await fetch(`/api${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  // The login expired or the account was deleted: App.jsx shows the login page
  if (res.status === 401 && !path.startsWith('/auth')) window.dispatchEvent(new Event('logged-out'));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export const api = {
  health: () => request('/health'),
  checkData: (file) => request('/data/check', { method: 'POST', body: file }),
  loadSampleData: (password) => request('/data/sample', { method: 'POST', body: { password } }),
  resetData: (password) => request('/data/reset', { method: 'POST', body: { password } }),
  importData: (file, password) => request('/data/import', { method: 'POST', body: { password, file } }),
  authStatus: () => request('/auth/status'),
  register: (u) => request('/auth/register', { method: 'POST', body: u }),
  login: (c) => request('/auth/login', { method: 'POST', body: c }),
  logout: () => request('/auth/logout', { method: 'POST' }),
  updateAccount: (values) => request('/auth/account', { method: 'PUT', body: values }),
  listStaff: () => request('/staff'),
  createStaff: (u) => request('/staff', { method: 'POST', body: u }),
  setStaffPassword: (id, password) => request(`/staff/${id}/password`, { method: 'PUT', body: { password } }),
  deleteStaff: (id) => request(`/staff/${id}`, { method: 'DELETE' }),
  listProperties: (month) => request(`/properties?month=${month}`),
  createProperty: (p) => request('/properties', { method: 'POST', body: p }),
  updateProperty: (id, p) => request(`/properties/${id}`, { method: 'PUT', body: p }),
  deleteProperty: (id) => request(`/properties/${id}`, { method: 'DELETE' }),
  archiveTenant: (propertyId, tenantId) => request(`/properties/${propertyId}/archive-tenant`, { method: 'POST', body: { tenant_id: tenantId } }),
  updateTenant: (id, t) => request(`/tenants/${id}`, { method: 'PUT', body: t }),
  listTenants: () => request('/tenants'),
  listPayments: (propertyId) => request(`/properties/${propertyId}/payments`),
  createPayment: (p) => request('/payments', { method: 'POST', body: p }),
  createPayments: (p) => request('/payments/bulk', { method: 'POST', body: p }),
  sendPayments: (p) => request('/payments/send', { method: 'POST', body: p }),
  receivePayments: (p) => request('/payments/receive', { method: 'POST', body: p }),
  updatePayment: (id, p) => request(`/payments/${id}`, { method: 'PUT', body: p }),
  receivePayment: (id, p) => request(`/payments/${id}/receive`, { method: 'POST', body: p }),
  cancelStep: (id, status) => request(`/payments/${id}/cancel`, { method: 'POST', body: { status } }),
  deletePayment: (id) => request(`/payments/${id}`, { method: 'DELETE' }),
  // period: YYYY-MM (month) or YYYY (year)
  listExpenses: (period) => request(`/expenses?period=${period}`),
  expenseSummary: (period) => request(`/expenses/summary?period=${period}`),
  createExpense: (e) => request('/expenses', { method: 'POST', body: e }),
  updateExpense: (id, e) => request(`/expenses/${id}`, { method: 'PUT', body: e }),
  decideExpense: (id, d) => request(`/expenses/${id}/decide`, { method: 'POST', body: d }),
  confirmExpenses: (items) => request('/expenses/confirm', { method: 'POST', body: { items } }),
  pettyCash: (period) => request(`/expenses/petty-cash?period=${period}`),
  addPettyCash: (period, amount) => request('/expenses/petty-cash/add', { method: 'POST', body: { period, amount } }),
  setPettyCash: (period, amount) => request('/expenses/petty-cash', { method: 'PUT', body: { period, amount } }),
  listCategories: () => request('/expenses/categories'),
  updateCategory: (oldName, category) => request(`/expenses/categories/${encodeURIComponent(oldName)}`, { method: 'PUT', body: category }),
  createCategory: (category) => request('/expenses/categories', { method: 'POST', body: category }),
  deleteExpense: (id) => request(`/expenses/${id}`, { method: 'DELETE' }),
  // query: type, id, user_id, action, before (all optional)
  listActivity: (query) => request(`/activity?${query}`),
  listActivityUsers: () => request('/activity/users'),
  pnl: (year) => request(`/reports/pnl?year=${year}`),
};
