// Ready-made data that several test files use, set up through the API

/** A month with income 100,000 (received rent) and expenses 30,000: profit 70,000 */
export async function profitOf70k(api) {
  const p = await api.property({ name: 'Big Shop', type: 'shop', rent: 100000, tenant: true });
  await api.collectAndReceive(p.id, 100000);
  await api.confirmedExpense({ propertyId: p.id, amount: 30000, description: 'Roof repair' });
  return p;
}
