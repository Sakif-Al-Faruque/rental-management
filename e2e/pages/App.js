// All page objects of the app in one place, so a test can say app.rent, app.expenses and so on.
import { BasePage } from './BasePage.js';
import { DashboardPage } from './DashboardPage.js';
import { ExpensesPage } from './ExpensesPage.js';
import { LoginPage } from './LoginPage.js';
import { LogPage, SettingsPage, StaffPage, TenantsPage } from './OtherPages.js';
import { PnlPage } from './PnlPage.js';
import { RentPage } from './RentPage.js';

export class App extends BasePage {
  constructor(page) {
    super(page);
    this.login = new LoginPage(page);
    this.dashboard = new DashboardPage(page);
    this.rent = new RentPage(page);
    this.expenses = new ExpensesPage(page);
    this.pnl = new PnlPage(page);
    this.staff = new StaffPage(page);
    this.tenants = new TenantsPage(page);
    this.log = new LogPage(page);
    this.settings = new SettingsPage(page);
  }
}
