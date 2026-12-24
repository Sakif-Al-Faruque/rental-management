// What every screen of the app has: the menu bar, the profile menu and pop-up windows.
import { expect } from '@playwright/test';
import { ADMIN } from '../support/env.js';

export class BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    this.page = page;
    this.nav = page.locator('nav.navbar .nav-links');
    this.profileButton = page.locator('.user-menu > button');
    this.profileMenu = page.locator('.profile-dropdown');
    this.heading = page.locator('.page-header h1');
    this.errorBanner = page.locator('.banner.error');
  }

  /** Logs in without the login form (through the API, in this browser), then opens a page such as 'rent' */
  async loginAs(user = ADMIN, hash = 'rent') {
    const res = await this.page.request.post('/api/auth/login', { data: { login: user.username, password: user.password } });
    if (!res.ok()) throw new Error(`Could not log in as ${user.username}: ${res.status()} ${await res.text()}`);
    const loaded = this.page.url().startsWith('http');
    await this.page.goto(`/#${hash}`);
    if (loaded) await this.page.reload(); // only the hash changed, so load the app again to pick up the login
    await this.page.waitForLoadState('networkidle');
  }

  /** Opens a page by its address, e.g. 'expenses' for #expenses, and waits for it */
  async open(hash) {
    const url = `/#${hash}`;
    if (this.page.url().endsWith(url)) await this.page.reload();
    else await this.page.goto(url);
    await this.page.waitForLoadState('networkidle');
  }

  /** Clicks a link of the menu bar, e.g. 'Profit & Loss' */
  async goTo(label) {
    await this.nav.getByRole('link', { name: label, exact: true }).click();
    await this.page.waitForLoadState('networkidle');
  }

  menuLinks() {
    return this.nav.getByRole('link');
  }

  async openProfileMenu() {
    await this.profileButton.click();
    await expect(this.profileMenu).toBeVisible();
  }

  async logOut() {
    await this.openProfileMenu();
    await this.profileMenu.getByRole('menuitem', { name: 'Log out' }).click();
  }

  /**
   * The input, select or text box of a form field, by the start of its label text, e.g. field('Monthly rent').
   * scope: where to look, such as a dialog; the whole page by default.
   */
  field(label, scope = this.page) {
    const start = typeof label === 'string' ? new RegExp(`^\\s*${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) : label;
    return scope.locator('label').filter({ hasText: start }).locator('input:not([type=checkbox]), select, textarea').first();
  }

  /** A pop-up window, found by its title */
  dialog(title) {
    return this.page.getByRole('dialog', { name: title });
  }

  /** Accepts the browser's own "OK / Cancel" question that the next click asks */
  acceptNextConfirm() {
    this.page.once('dialog', (d) => d.accept());
  }

  /** A card of the page by its label, e.g. 'Expected rent': its big value */
  cardValue(label) {
    return this.page.locator('.card').filter({ has: this.page.locator('.card-label', { hasText: new RegExp(`^${label}`) }) }).locator('.card-value');
  }
  card(label) {
    return this.page.locator('.card').filter({ has: this.page.locator('.card-label', { hasText: new RegExp(`^${label}`) }) });
  }

  /** Waits for the next file download that `action` starts */
  async download(action) {
    const [file] = await Promise.all([this.page.waitForEvent('download'), action()]);
    return file;
  }
}
