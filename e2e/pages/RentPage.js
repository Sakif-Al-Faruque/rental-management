// The Rent page (#rent): the cards, the unpaid rent box, the table of properties and its windows.
import { expect } from '@playwright/test';
import { BasePage } from './BasePage.js';

export class RentPage extends BasePage {
  constructor(page) {
    super(page);
    this.addButton = page.getByRole('button', { name: '+ Add property' });
    this.table = page.locator('table.rent-table');
    this.rows = this.table.locator('tbody tr:not(.empty-row)');
    this.emptyRow = this.table.locator('tbody tr.empty-row');
    this.totalRow = this.table.locator('tfoot .rent-total-row');
    this.search = page.getByPlaceholder('Search property, ID or tenant…');
    this.statusFilter = page.locator('.rent-panel .toolbar select');
    this.selectBar = page.locator('.rent-panel .select-bar');
    this.selectAll = this.selectBar.getByLabel('Select all');
    this.selectedCount = this.selectBar.getByRole('status');
    this.duesNote = page.locator('section.dues-note');
    this.duesMore = page.getByRole('button', { name: /^Show more/ });
    this.locationToggle = page.getByRole('group', { name: 'Location' });
    this.monthInput = page.locator('main input[type="month"]').first();
  }

  async goto() {
    await this.open('rent');
    await expect(this.heading).toHaveText('Rent collection');
  }

  /** Shows another month (YYYY-MM) and waits for its rents */
  async showMonth(month) {
    const loaded = this.page.waitForResponse((r) => r.url().includes(`/api/properties?month=${month}`) && r.ok());
    await this.monthInput.fill(month);
    await loaded;
    await expect(this.monthInput).toHaveValue(month);
  }

  // ---- The table ----
  row(name) {
    return this.rows.filter({ has: this.page.locator('.prop .strong', { hasText: new RegExp(`^${escape(name)}$`) }) });
  }
  cell(name, label) {
    return this.row(name).locator(`td[data-label="${label}"]`);
  }
  status(name) {
    return this.cell(name, 'Status').locator('.badge');
  }
  /** The tenant cell's "Archived" badge, shown when the month's tenant has been archived */
  archivedBadge(name) {
    return this.cell(name, 'Tenant').locator('.badge');
  }
  rowButton(name, label) {
    return this.row(name).getByRole('button', { name: label, exact: true });
  }
  async tick(...names) {
    for (const name of names) await this.row(name).getByRole('checkbox').check();
  }
  /** The cells of the Total row: rent, due rent, collected */
  total(label) {
    return this.totalRow.locator(`td[data-label="${label}"]`);
  }
  async filterType(label) {
    await this.page.locator('.rent-panel .toolbar .segmented').getByRole('button', { name: label, exact: true }).click();
  }
  async filterStatus(label) {
    await this.statusFilter.selectOption({ label });
  }
  async filterLocation(label) {
    await this.locationToggle.getByRole('button', { name: label, exact: true }).click();
  }
  bulkButton(name) {
    return this.selectBar.getByRole('button', { name: new RegExp(`^${escape(name)} · `) });
  }

  // ---- Windows ----
  propertyForm() {
    return this.page.getByRole('dialog', { name: /^(Add property|Edit )/ });
  }

  /** Fills and saves the Add property window. tenant: { name, nid, phone, onboarded_on, company_name } */
  async addProperty({ type = 'apartment', name, location, address = '', rent, dueDay, tenant }) {
    await this.addButton.click();
    const form = this.propertyForm();
    await form.getByRole('button', { name: type === 'shop' ? '🏪 Shop' : '🏠 Apartment' }).click();
    await this.field('Name / unit no.', form).fill(name);
    if (location) await this.field('Location', form).selectOption({ label: location });
    if (address) await this.field('Address', form).fill(address);
    await this.field('Monthly rent', form).fill(String(rent));
    if (dueDay) await this.field('Due day of month', form).fill(String(dueDay));
    if (tenant) {
      await form.getByRole('switch', { name: 'Occupied' }).click();
      await this.fillTenant(form, tenant);
    }
    await form.getByRole('button', { name: 'Save', exact: true }).click();
  }

  async fillTenant(form, { name, nid, passport, phone, onboarded_on, company_name, company_type }) {
    await this.field("Tenant's name", form).fill(name);
    if (nid) await this.field('NID number', form).fill(nid);
    if (passport) await this.field('Passport number', form).fill(passport);
    await this.field('Phone number', form).fill(phone);
    await this.field('Onboarding day', form).fill(onboarded_on);
    if (company_name) await this.field('Company name', form).fill(company_name);
    if (company_type) await this.field('Company type', form).fill(company_type);
  }

  paymentForm() {
    return this.page.getByRole('dialog', { name: /collection · / });
  }

  /** Collect on a row; amount: what to type, or nothing to keep the amount filled in. Returns the invoice download. */
  async collect(name, amount) {
    await this.rowButton(name, 'Collect').click();
    const form = this.paymentForm();
    if (amount !== undefined) await this.field('Amount', form).fill(String(amount));
    return this.download(() => form.getByRole('button', { name: 'Save collection' }).click());
  }

  bulkForm() {
    return this.page.getByRole('dialog', { name: /^(Collect from|Send collection of|Receive collection of) / });
  }

  historyWindow(name) {
    return this.dialog(`History · ${name}`);
  }
  async openHistory(name) {
    await this.rowButton(name, 'History').click();
    const win = this.historyWindow(name);
    await expect(win.locator('.history-tabs')).toBeVisible();
    return win;
  }
  historyTab(win, label) {
    return win.locator('.history-tabs').getByRole('button', { name: new RegExp(`^${label} \\(`) });
  }
}

export const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
