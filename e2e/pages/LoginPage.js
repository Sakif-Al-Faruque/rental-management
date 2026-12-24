// The first screen: the Login and Registration tabs, and the cover that opens after logging in.
import { expect } from '@playwright/test';
import { BasePage } from './BasePage.js';

export class LoginPage extends BasePage {
  constructor(page) {
    super(page);
    this.card = page.locator('.auth-card');
    this.loginTab = this.card.getByRole('button', { name: 'Login', exact: true });
    this.registerTab = this.card.getByRole('button', { name: 'Registration', exact: true });
    this.loginField = this.field('Username or email', this.card);
    this.passwordField = this.field('Password', this.card);
    this.loginButton = this.card.getByRole('button', { name: 'Log in' });
    this.registerButton = this.card.getByRole('button', { name: 'Register' });
    this.error = this.card.locator('.form-error');
    this.cover = page.locator('.cover');
    this.coverHandle = page.getByRole('button', { name: 'Drag up to open the dashboard' });
  }

  async goto() {
    await this.page.goto('/');
    await expect(this.card).toBeVisible();
  }

  async login(login, password) {
    if (await this.loginTab.isVisible()) await this.loginTab.click();
    await this.loginField.fill(login);
    await this.passwordField.fill(password);
    await this.loginButton.click();
  }

  async register({ username, email, phone, password }) {
    await this.registerTab.click();
    await this.field('Username', this.card).fill(username);
    await this.field('Email', this.card).fill(email);
    await this.field('Phone number', this.card).fill(phone);
    await this.field('Password', this.card).fill(password);
    await this.registerButton.click();
  }

  /** After logging in, the admin sees a cover first; its handle opens the dashboard */
  async openCover() {
    await expect(this.cover).toBeVisible();
    await this.coverHandle.click();
    await expect(this.cover).toBeHidden();
  }
}
