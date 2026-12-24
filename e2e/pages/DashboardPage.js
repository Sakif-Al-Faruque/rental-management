// The Dashboard (#dashboard, admin only): rent this month, the profit ring and the property lists.
import { expect } from '@playwright/test';
import { BasePage } from './BasePage.js';

export class DashboardPage extends BasePage {
  constructor(page) {
    super(page);
    this.ring = page.locator('.profit-ring');
    this.ringButton = this.ring.locator('.ring button');
    this.ringLabel = this.ring.locator('.ring-label');
    this.ringDigits = this.ring.locator('.ring-digits');
    this.ringNote = this.ring.locator('p.muted');
    this.showCover = page.getByRole('button', { name: 'Show cover' });
    this.cover = page.locator('.cover');
    this.coverHandle = page.getByRole('button', { name: 'Drag up to open the dashboard' });
    this.topExpenses = page.locator('.dash-section').filter({ has: page.getByRole('heading', { name: /^Top expenses/ }) });
  }

  /** Opens the dashboard and its cover */
  async goto() {
    await this.open('dashboard');
    if (await this.cover.isVisible()) await this.coverHandle.click();
    await expect(this.heading).toHaveText('Dashboard');
    await expect(this.ring).toBeVisible();
  }

  /** The section with this heading, e.g. 'Not rented yet' */
  section(heading) {
    return this.page.locator('.dash-section').filter({ has: this.page.getByRole('heading', { name: heading }) });
  }
  cards(heading) {
    return this.section(heading).locator('.property-card');
  }
  /** The figure under a label in "Rent collected in …", e.g. 'Collected' or 'Received' */
  rentFigure(label) {
    return this.page.locator('.dash-section .card').filter({ has: this.page.locator('.card-label', { hasText: new RegExp(`^${label}$`) }) }).locator('.card-value > span').first();
  }

  withdrawWindow() {
    return this.dialog('Withdraw');
  }
  async openWithdraw() {
    await this.ringButton.click();
    await expect(this.withdrawWindow()).toBeVisible();
    return this.withdrawWindow();
  }
}
