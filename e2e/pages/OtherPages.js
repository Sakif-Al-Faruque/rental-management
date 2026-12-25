// The smaller admin pages: Staff (#staff), Tenants (#tenants), the activity Log (#log) and Settings (#settings).
import { expect } from '@playwright/test';
import { BasePage } from './BasePage.js';
import { escape } from './RentPage.js';

export class StaffPage extends BasePage {
  constructor(page) {
    super(page);
    this.form = page.locator('.staff-form form');
    this.createButton = page.getByRole('button', { name: 'Create staff' });
    this.photo = this.form.locator('input[type=file]');
    this.formError = this.form.locator('.form-error');
    this.created = this.form.locator('.form-success');
    this.rows = page.locator('.panel table tbody tr');
  }

  async goto() {
    await this.open('staff');
    await expect(this.heading).toHaveText('Staff');
  }

  /** Fills the Create staff account form. photo: a { name, mimeType, buffer } file, or a path. */
  async fill({ username, email, phone, password, location, photo }) {
    await this.field('Username', this.form).fill(username);
    await this.field('Email', this.form).fill(email);
    await this.field('Phone number', this.form).fill(phone);
    await this.field('Password', this.form).fill(password);
    if (location) await this.field('Location', this.form).selectOption({ label: location });
    if (photo) await this.photo.setInputFiles(photo);
  }

  row(username) {
    return this.rows.filter({ has: this.page.locator('.strong', { hasText: new RegExp(`^${escape(username)}$`) }) });
  }

  async setPassword(username, password) {
    await this.row(username).getByRole('button', { name: 'New password' }).click();
    const win = this.dialog(`New password · ${username}`);
    await this.field('New password', win).fill(password);
    await win.getByRole('button', { name: 'Save password' }).click();
    await expect(win).toBeHidden();
  }
}

export class TenantsPage extends BasePage {
  constructor(page) {
    super(page);
    this.search = page.getByPlaceholder(/^Search name, phone/);
    this.rows = page.locator('.panel table tbody tr:not(.empty-row)');
  }

  async goto() {
    await this.open('tenants');
    await expect(this.heading).toHaveText('Tenants');
  }

  row(name) {
    return this.rows.filter({ has: this.page.locator('.strong', { hasText: new RegExp(`^${escape(name)}$`) }) });
  }
  status(name) {
    return this.row(name).locator('td[data-label="Status"] .badge');
  }
  archived(name) {
    return this.row(name).locator('td[data-label="Archived"]');
  }
  async show(label) {
    await this.page.locator('.page-header, .toolbar').getByRole('button', { name: label, exact: true }).first().click();
  }
}

export class LogPage extends BasePage {
  constructor(page) {
    super(page);
    this.rows = page.locator('table.log tbody tr');
    this.person = page.getByRole('combobox', { name: 'Person' });
    this.action = page.getByRole('combobox', { name: 'Action' });
    this.recordType = page.getByRole('combobox', { name: 'Record type' });
  }

  async goto() {
    await this.open('log');
    await expect(this.heading).toHaveText('Activity log');
  }

  /** The entries (rows) whose Action badge is this text, e.g. 'Wrong password' */
  withAction(label, scope = this.page) {
    return scope.locator('table.log tbody tr').filter({ has: this.page.locator('td[data-label="Action"] .badge', { hasText: new RegExp(`^${escape(label)}$`) }) });
  }
  actions(scope = this.page) {
    return scope.locator('table.log tbody td[data-label="Action"] .badge');
  }
}

export class SettingsPage extends BasePage {
  constructor(page) {
    super(page);
    this.adminInfo = page.locator('form.admin-info');
    this.saveChanges = this.adminInfo.getByRole('button', { name: 'Save changes' });
    this.undoChanges = this.adminInfo.getByRole('button', { name: 'Undo changes' });
    this.adminError = this.adminInfo.locator('.form-error');
    this.adminSaved = this.adminInfo.locator('.form-ok');
    this.exportButton = page.locator('.settings-row').filter({ hasText: 'Export data' }).getByRole('button', { name: 'Export' });
    this.importFile = page.locator('.import-row input[type=file]');
    this.sampleButton = page.locator('.settings-row.caution').getByRole('button', { name: 'Load sample data' });
    this.deleteButton = page.locator('.settings-row.danger').getByRole('button', { name: 'Delete all data' });
  }

  async goto() {
    await this.open('settings');
    await expect(this.heading).toHaveText('Settings');
  }

  adminField(label) {
    return this.field(label, this.adminInfo);
  }

  /** Load sample data or Delete all data: asks for the password, then runs */
  async dangerAction(button, title, password) {
    await button.click();
    const win = this.dialog(title);
    await this.field('Your admin password', win).fill(password);
    await win.getByRole('button', { name: 'Proceed' }).click();
    return win;
  }
}
