// The Profit & Loss page (#pnl, admin only): the year cards and the month-by-month table.
import { expect } from '@playwright/test';
import { BasePage } from './BasePage.js';
import { escape } from './RentPage.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export class PnlPage extends BasePage {
  constructor(page) {
    super(page);
    this.table = page.locator('table.pnl-table');
  }

  async goto() {
    await this.open('pnl');
    await expect(this.table).toBeVisible();
  }

  /** A row of the table by its first cell, e.g. 'Received rent', 'Total income', 'Net profit', 'Margin' */
  row(label) {
    return this.table.locator('tbody tr, tfoot tr').filter({ has: this.page.locator('td:first-child', { hasText: new RegExp(`^${escape(label)}$`) }) });
  }
  /** The cell of a row for a month (YYYY-MM), or for the whole year with 'year' */
  cell(label, month) {
    // columns: label, Jan … Dec, year
    const index = month === 'year' ? 13 : Number(month.slice(5, 7));
    return this.row(label).locator('td').nth(index);
  }
  monthHeader(month) {
    return MONTHS[Number(month.slice(5, 7)) - 1];
  }
}
