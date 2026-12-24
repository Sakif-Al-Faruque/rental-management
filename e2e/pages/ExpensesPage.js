// The Expenses page (#expenses): the cards, By property, By category, the expense list and its windows.
import { expect } from '@playwright/test';
import { BasePage } from './BasePage.js';
import { escape } from './RentPage.js';

export class ExpensesPage extends BasePage {
  constructor(page) {
    super(page);
    this.requestButton = page.getByRole('button', { name: 'Request expense' });
    this.addCategoryButton = page.getByRole('button', { name: 'Add Expense category' });
    this.list = page.locator('#expense-list');
    this.rows = this.list.locator('tbody tr:not(.empty-row)');
    this.emptyRow = this.list.locator('tbody tr.empty-row');
    this.footer = this.list.locator('tfoot tr');
    this.search = page.getByPlaceholder('Search description or vendor…');
    this.statusFilter = this.list.getByRole('combobox', { name: 'Status' });
    this.clearFilters = page.getByRole('button', { name: 'Clear filters' });
    this.selectAll = this.list.locator('.select-bar').getByLabel('Select all');
    this.byProperty = page.locator('.panel').filter({ has: page.getByRole('heading', { name: 'By property' }) });
    this.byCategory = page.locator('.panel').filter({ has: page.getByRole('heading', { name: 'By category' }) });
    this.addPettyCash = this.card('Petty cash').getByRole('button', { name: 'Add amount' });
    this.remainingCard = page.locator('button.card').filter({ hasText: 'Remaining expenses' });
  }

  async goto() {
    await this.open('expenses');
    await expect(this.heading).toHaveText('Expenses');
  }

  row(description) {
    return this.rows.filter({ has: this.page.locator('td.stack-title > div:first-child', { hasText: new RegExp(`^${escape(description)}$`) }) });
  }
  /** The status badge of a row: Request pending, Confirmed or Later */
  status(description) {
    return this.row(description).locator('td[data-label="Status"] .badge');
  }
  amount(description) {
    return this.row(description).locator('td[data-label="Amount"]');
  }
  rowButton(description, label) {
    return this.row(description).getByRole('button', { name: label, exact: true });
  }
  async tick(...descriptions) {
    for (const d of descriptions) await this.row(d).getByRole('checkbox').check();
  }

  expenseForm() {
    return this.page.getByRole('dialog', { name: /^(Request expense|Modify request)$/ });
  }
  /** Fills and sends the Request expense window. property: its name, or nothing for General. */
  async requestExpense({ property, description, category, amount, date, vendor }) {
    await this.requestButton.click();
    const form = this.expenseForm();
    if (property) await this.field('Property', form).selectOption({ label: property });
    await this.field('Description', form).fill(description);
    if (category) await this.field('Category', form).selectOption({ label: category });
    await this.field('Amount', form).fill(String(amount));
    if (date) await this.field('Date', form).fill(date);
    if (vendor) await this.field('Paid to (vendor)', form).fill(vendor);
    await form.getByRole('button', { name: 'Request expense', exact: true }).click();
    await expect(form).toBeHidden();
  }

  /** The Confirm expense window (or Confirm with petty cash, for the Cash button) */
  previewWindow(cash = false) {
    return this.dialog(cash ? 'Confirm with petty cash' : 'Confirm expense');
  }

  async confirm(description) {
    await this.rowButton(description, 'Confirm').click();
    const win = this.previewWindow();
    await win.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(win).toBeHidden();
  }

  categoryBar(name) {
    return this.byCategory.locator('.bar-row').filter({ has: this.page.locator('.bar-label', { hasText: new RegExp(`^${escape(name)}$`) }) });
  }
  propertyRow(name) {
    return this.byProperty.locator('tbody tr').filter({ hasText: name });
  }

  async addPetty(amount) {
    await this.addPettyCash.click();
    const win = this.page.getByRole('dialog', { name: /^Add petty cash for / });
    await this.field('Amount to add', win).fill(String(amount));
    await win.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(win).toBeHidden();
  }

  categoryWindow() {
    return this.page.getByRole('dialog', { name: /expense category$/ });
  }
}
