// Alfred Finance - Main Application File
// Initializes the application and manages navigation

import CONFIG from './config.js';
import dbManager from './data/DatabaseManager.js';
import storageService from './data/StorageService.js';
import transactionService from './services/TransactionService.js';
import ocrService, { OcrError } from './integrations/OcrService.js';
import receiptScanner from './components/ReceiptScanner.js';

class AlfredFinance {
  constructor() {
    this.currentPage = 'dashboard';
    this.isInitialized = false;
  }

  /**
   * Initialize the application
   */
  async init() {
    try {
      console.log('ðŸš€ Initializing Alfred Finance...');

      // Check browser compatibility
      this.checkBrowserCompatibility();

      // Initialize database
      await dbManager.initialize();

      // Initialize theme
      this.initializeTheme();

      // Set up event listeners
      this.setupEventListeners();

      // Load initial page
      await this.loadPage('dashboard');

      // Hide loading screen and show app
      document.getElementById('loading-screen').classList.add('hidden');
      document.getElementById('app').classList.remove('hidden');

      this.isInitialized = true;
      console.log('âœ“ Alfred Finance initialized successfully');

      // Show welcome message for first-time users
      this.checkFirstTimeUser();

    } catch (error) {
      console.error('âœ— Initialization failed:', error);
      this.showError('Failed to initialize application. Please refresh the page.');
    }
  }

  /**
   * Check browser compatibility
   */
  checkBrowserCompatibility() {
    const required = {
      indexedDB: typeof indexedDB !== 'undefined',
      localStorage: storageService.constructor.isAvailable(),
      serviceWorker: 'serviceWorker' in navigator,
      fetch: typeof fetch !== 'undefined'
    };

    const missing = Object.entries(required)
      .filter(([key, value]) => !value)
      .map(([key]) => key);

    if (missing.length > 0) {
      console.warn('Missing browser features:', missing);
      this.showWarning(`Some features may not work. Missing: ${missing.join(', ')}`);
    }
  }

  /**
   * Initialize theme
   */
  initializeTheme() {
    const savedTheme = storageService.getTheme();
    this.applyTheme(savedTheme);
  }

  /**
   * Apply theme
   */
  applyTheme(theme) {
    if (theme === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark');
      document.getElementById('theme-toggle').innerHTML = '<i class="fas fa-sun text-gray-600"></i>';
    } else {
      document.documentElement.removeAttribute('data-theme');
      document.getElementById('theme-toggle').innerHTML = '<i class="fas fa-moon text-gray-600"></i>';
    }
  }

  /**
   * Set up event listeners
   */
  setupEventListeners() {
    // Navigation links
    document.querySelectorAll('.nav-link').forEach(link => {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        const page = e.currentTarget.getAttribute('data-page');
        this.loadPage(page);
      });
    });

    // Mobile menu toggle
    document.getElementById('mobile-menu-toggle').addEventListener('click', () => {
      document.getElementById('mobile-nav').classList.toggle('hidden');
    });

    // Theme toggle
    document.getElementById('theme-toggle').addEventListener('click', () => {
      const currentTheme = storageService.getTheme();
      const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
      storageService.setTheme(newTheme);
      this.applyTheme(newTheme);
    });

    // Add transaction button
    document.getElementById('add-transaction-btn').addEventListener('click', () => {
      this.openTransactionModal();
    });

    // Scan receipt button
    document.getElementById('scan-receipt-btn').addEventListener('click', () => {
      this.openScanner('receipt');
    });

    // Transaction modal close buttons
    document.getElementById('close-transaction-modal').addEventListener('click', () => {
      this.closeTransactionModal();
    });

    document.getElementById('cancel-transaction').addEventListener('click', () => {
      this.closeTransactionModal();
    });

    // Click outside modal to close
    document.getElementById('transaction-modal').addEventListener('click', (e) => {
      if (e.target.id === 'transaction-modal') {
        this.closeTransactionModal();
      }
    });

    // Transaction form submission
    document.getElementById('transaction-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      await this.handleTransactionSubmit(e);
    });

    // Set today's date as default
    document.querySelector('input[name="date"]').value = new Date().toISOString().split('T')[0];
  }

  /**
   * Load a page
   */
  async loadPage(pageName) {
    try {
      // Update active nav link
      document.querySelectorAll('.nav-link').forEach(link => {
        link.classList.remove('active', 'text-blue-500', 'font-semibold');
        if (link.getAttribute('data-page') === pageName) {
          link.classList.add('active', 'text-blue-500', 'font-semibold');
        }
      });

      // Close mobile menu
      document.getElementById('mobile-nav').classList.add('hidden');

      // Load page content
      const contentArea = document.getElementById('page-content');
      
      switch(pageName) {
        case 'dashboard':
          await this.loadDashboard();
          break;
        case 'transactions':
          await this.loadTransactions();
          break;
        case 'investments':
          await this.loadInvestments();
          break;
        case 'debts':
          await this.loadDebts();
          break;
        case 'settings':
          await this.loadSettings();
          break;
        default:
          contentArea.innerHTML = '<h2>Page not found</h2>';
      }

      this.currentPage = pageName;
    } catch (error) {
      console.error('Error loading page:', error);
      this.showError('Failed to load page');
    }
  }

  /**
   * Load Dashboard
   */
  async loadDashboard() {
    const contentArea = document.getElementById('page-content');
    
    // Get data
    const transactions = await transactionService.getAllTransactions();
    const today = new Date();
    const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
    const endOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    
    const stats = await transactionService.getStatistics(startOfMonth, endOfMonth);
    const recentTransactions = await transactionService.getRecentTransactions(5);
    const expensesByCategory = await transactionService.getExpensesByCategory(startOfMonth, endOfMonth);

    // Build dashboard HTML
    contentArea.innerHTML = `
      <div class="mb-6">
        <h2 class="text-2xl font-bold text-gray-800 mb-2">Dashboard</h2>
        <p class="text-gray-600">Welcome back! Here's your financial overview for ${today.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</p>
      </div>

      <!-- Stats Grid -->
      <div class="stats-grid mb-8">
        <div class="stat-card">
          <div class="stat-label">Total Balance</div>
          <div class="stat-value text-blue-600">${transactionService.formatCurrency(stats.balance)}</div>
          <div class="stat-change ${stats.balance >= 0 ? 'positive' : 'negative'}">
            <i class="fas fa-${stats.balance >= 0 ? 'arrow-up' : 'arrow-down'}"></i>
            ${stats.balance >= 0 ? 'Positive' : 'Negative'} balance
          </div>
        </div>

        <div class="stat-card">
          <div class="stat-label">Income This Month</div>
          <div class="stat-value text-green-600">${transactionService.formatCurrency(stats.totalIncome)}</div>
          <div class="stat-change text-gray-600">
            ${stats.transactionCount} transactions
          </div>
        </div>

        <div class="stat-card">
          <div class="stat-label">Expenses This Month</div>
          <div class="stat-value text-red-600">${transactionService.formatCurrency(stats.totalExpenses)}</div>
          <div class="stat-change text-gray-600">
            Avg: ${transactionService.formatCurrency(stats.averageExpense || 0)}
          </div>
        </div>

        <div class="stat-card">
          <div class="stat-label">Savings Rate</div>
          <div class="stat-value text-purple-600">
            ${stats.totalIncome > 0 ? ((stats.balance / stats.totalIncome) * 100).toFixed(1) : 0}%
          </div>
          <div class="stat-change text-gray-600">
            ${stats.totalIncome > 0 ? (stats.balance >= stats.totalIncome * 0.2 ? 'Good progress' : 'Can improve') : 'No data'}
          </div>
        </div>
      </div>

      <!-- Charts and Recent Transactions -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        <!-- Expenses by Category Chart -->
        <div class="card">
          <h3 class="card-title">Expenses by Category</h3>
          <canvas id="expenses-chart" height="250"></canvas>
        </div>

        <!-- Recent Transactions -->
        <div class="card">
          <div class="flex justify-between items-center mb-4">
            <h3 class="card-title mb-0">Recent Transactions</h3>
            <a href="#" data-page="transactions" class="text-blue-500 text-sm hover:underline">View All</a>
          </div>
          ${recentTransactions.length > 0 ? `
            <div class="space-y-3">
              ${recentTransactions.map(t => `
                <div class="flex justify-between items-center py-2 border-b border-gray-100 last:border-b-0">
                  <div class="flex items-center gap-3">
                    <div class="w-10 h-10 rounded-full flex items-center justify-center ${t.type === 'income' ? 'bg-green-100 text-green-600' : 'bg-red-100 text-red-600'}">
                      <i class="fas fa-${t.type === 'income' ? 'arrow-down' : 'arrow-up'}"></i>
                    </div>
                    <div>
                      <div class="font-medium text-gray-800">${t.description || t.category}</div>
                      <div class="text-sm text-gray-500">${transactionService.formatDate(t.date)}</div>
                    </div>
                  </div>
                  <div class="text-right">
                    <div class="font-semibold ${t.type === 'income' ? 'text-green-600' : 'text-red-600'}">
                      ${t.type === 'income' ? '+' : '-'}${transactionService.formatCurrency(t.amount)}
                    </div>
                    <div class="text-xs text-gray-500">${t.category}</div>
                  </div>
                </div>
              `).join('')}
            </div>
          ` : `
            <div class="text-center py-8 text-gray-500">
              <i class="fas fa-inbox text-4xl mb-3"></i>
              <p>No transactions yet</p>
              <button class="btn btn-primary mt-4" id="add-first-transaction">Add Your First Transaction</button>
            </div>
          `}
        </div>
      </div>

      <!-- Quick Actions -->
      <div class="card">
        <h3 class="card-title">Quick Actions</h3>
        <div class="grid grid-cols-2 md:grid-cols-4 gap-4">
          <button class="p-4 border-2 border-gray-200 rounded-lg hover:border-blue-500 hover:bg-blue-50 transition text-center" id="quick-add-transaction">
            <i class="fas fa-plus-circle text-3xl text-blue-500 mb-2"></i>
            <div class="text-sm font-medium">Add Transaction</div>
          </button>
          <button class="p-4 border-2 border-gray-200 rounded-lg hover:border-teal-500 hover:bg-teal-50 transition text-center" id="quick-scan-receipt">
            <i class="fas fa-camera text-3xl text-teal-500 mb-2"></i>
            <div class="text-sm font-medium">Scan Receipt</div>
          </button>
          <button class="p-4 border-2 border-gray-200 rounded-lg hover:border-indigo-500 hover:bg-indigo-50 transition text-center" id="quick-import-statement">
            <i class="fas fa-file-invoice-dollar text-3xl text-indigo-500 mb-2"></i>
            <div class="text-sm font-medium">Import Statement</div>
          </button>
          <button class="p-4 border-2 border-gray-200 rounded-lg hover:border-purple-500 hover:bg-purple-50 transition text-center" id="quick-ai-advisor" disabled title="Coming in Phase 4">
            <i class="fas fa-robot text-3xl text-purple-300 mb-2"></i>
            <div class="text-sm font-medium text-gray-400">AI Advisor</div>
          </button>
        </div>
      </div>
    `;

    // Initialize chart
    if (expensesByCategory.length > 0) {
      this.renderExpensesChart(expensesByCategory);
    }

    // Add event listener for "Add First Transaction" button
    const addFirstBtn = document.getElementById('add-first-transaction');
    if (addFirstBtn) {
      addFirstBtn.addEventListener('click', () => this.openTransactionModal());
    }

    // Quick actions
    document.getElementById('quick-add-transaction')?.addEventListener('click', () => this.openTransactionModal());
    document.getElementById('quick-scan-receipt')?.addEventListener('click', () => this.openScanner('receipt'));
    document.getElementById('quick-import-statement')?.addEventListener('click', () => this.openScanner('statement'));
  }

  /**
   * Render expenses chart
   */
  renderExpensesChart(data) {
    const ctx = document.getElementById('expenses-chart');
    if (!ctx) return;

    const totalExpenses = data.reduce((sum, item) => sum + item.amount, 0);
    const chartData = data.map(item => ({
      ...item,
      percentage: ((item.amount / totalExpenses) * 100).toFixed(1)
    }));

    new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: chartData.map(d => d.category),
        datasets: [{
          data: chartData.map(d => d.amount),
          backgroundColor: CONFIG.UI.CHART_COLORS,
          borderWidth: 2,
          borderColor: '#ffffff'
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              padding: 15,
              font: {
                size: 12
              }
            }
          },
          tooltip: {
            callbacks: {
              label: function(context) {
                const label = context.label || '';
                const value = transactionService.formatCurrency(context.raw);
                const percent = chartData[context.dataIndex].percentage;
                return `${label}: ${value} (${percent}%)`;
              }
            }
          }
        }
      }
    });
  }

  /**
   * Load other pages (placeholder)
   */
  async loadTransactions() {
    document.getElementById('page-content').innerHTML = `
      <div class="card">
        <h2 class="text-2xl font-bold mb-4">Transactions</h2>
        <p class="text-gray-600">Transaction list will be implemented in Phase 1.</p>
      </div>
    `;
  }

  async loadInvestments() {
    document.getElementById('page-content').innerHTML = `
      <div class="card">
        <h2 class="text-2xl font-bold mb-4">Investments</h2>
        <p class="text-gray-600">Investment tracking will be implemented in Phase 3.</p>
      </div>
    `;
  }

  async loadDebts() {
    document.getElementById('page-content').innerHTML = `
      <div class="card">
        <h2 class="text-2xl font-bold mb-4">Debts</h2>
        <p class="text-gray-600">Debt tracking will be implemented in Phase 3.</p>
      </div>
    `;
  }

  async loadSettings() {
    const baseUrl = ocrService.getBaseUrl();
    const hasKey = Boolean(ocrService.getApiKey());

    document.getElementById('page-content').innerHTML = `
      <div class="mb-6">
        <h2 class="text-2xl font-bold text-gray-800 mb-2">Settings</h2>
        <p class="text-gray-600">Connect Alfred to the services you host yourself.</p>
      </div>

      <div class="card">
        <h3 class="card-title">Document Scanning (OCR)</h3>
        <p class="text-gray-600 mb-4">
          Address and key of your self-hosted OCR service. Both stay on this device.
        </p>

        <div class="form-group">
          <label class="form-label" for="ocr-base-url">Service URL</label>
          <input type="url" id="ocr-base-url" class="form-input"
                 placeholder="https://ocr.yourdomain.com" value="${this._escape(baseUrl)}">
        </div>

        <div class="form-group">
          <label class="form-label" for="ocr-api-key">API Key</label>
          <input type="password" id="ocr-api-key" class="form-input"
                 placeholder="${hasKey ? 'Saved — type to replace' : 'Paste the key from your VPS'}"
                 autocomplete="off">
        </div>

        <div class="flex gap-3 flex-wrap">
          <button class="btn btn-primary" id="ocr-save-settings">
            <i class="fas fa-save mr-2"></i>Save
          </button>
          <button class="btn btn-outline" id="ocr-test-connection">
            <i class="fas fa-plug mr-2"></i>Test Connection
          </button>
        </div>

        <div id="ocr-settings-status" class="mt-4"></div>
      </div>
    `;

    document.getElementById('ocr-save-settings').addEventListener('click', () => this.saveOcrSettings());
    document.getElementById('ocr-test-connection').addEventListener('click', () => this.testOcrConnection());
  }

  /**
   * Escape a value for interpolation into innerHTML.
   */
  _escape(value) {
    if (value === null || value === undefined) return '';
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Persist the OCR service settings.
   */
  saveOcrSettings() {
    const url = document.getElementById('ocr-base-url').value.trim();
    const key = document.getElementById('ocr-api-key').value.trim();

    try {
      ocrService.setBaseUrl(url);
      // An empty box means "leave the stored key alone", not "clear it".
      if (key) ocrService.setApiKey(key);
      document.getElementById('ocr-api-key').value = '';
      this.showSuccess('OCR settings saved');
      this.setOcrStatus('success', 'Saved. Use Test Connection to confirm the service answers.');
    } catch (error) {
      this.showError(error.message || 'Could not save OCR settings');
      this.setOcrStatus('error', error.message || 'Could not save OCR settings');
    }
  }

  /**
   * Probe /health so a misconfiguration surfaces here rather than mid-scan.
   */
  async testOcrConnection() {
    const button = document.getElementById('ocr-test-connection');
    const original = button.innerHTML;
    button.disabled = true;
    button.innerHTML = '<i class="fas fa-spinner fa-spin mr-2"></i>Testing…';

    try {
      const health = await ocrService.checkHealth();
      if (health.engine_ready) {
        this.setOcrStatus('success', `Connected. Engine ready (${this._escape(health.ocr_version)}, ${this._escape(health.lang)}).`);
      } else {
        this.setOcrStatus(
          'warning',
          `Reachable, but the engine is not ready yet: ${this._escape(health.engine_error || 'still loading')}. ` +
          'Models load on first start — wait a minute and test again.'
        );
      }
    } catch (error) {
      const message = error instanceof OcrError ? error.message : 'Could not reach the OCR service.';
      this.setOcrStatus('error', this._escape(message));
    } finally {
      button.disabled = false;
      button.innerHTML = original;
    }
  }

  setOcrStatus(kind, message) {
    const container = document.getElementById('ocr-settings-status');
    if (!container) return;
    const icon = kind === 'success' ? 'circle-check' : kind === 'warning' ? 'triangle-exclamation' : 'circle-exclamation';
    container.innerHTML = `
      <div class="alert alert-${kind === 'error' ? 'error' : kind}">
        <i class="fas fa-${icon} mr-2"></i>${message}
      </div>
    `;
  }

  /**
   * Open the scan flow and refresh the current page after anything is saved.
   */
  openScanner(mode = 'receipt') {
    receiptScanner.open(mode, {
      onSaved: async ({ saved = 0, failed = 0 }) => {
        if (saved > 0) {
          this.showSuccess(`${saved} transaction${saved === 1 ? '' : 's'} saved from the scan`);
        }
        if (failed > 0) {
          this.showError(`${failed} row${failed === 1 ? '' : 's'} could not be saved`);
        }
        if (saved > 0) await this.loadPage(this.currentPage);
      }
    });
  }

  /**
   * Open transaction modal
   */
  openTransactionModal() {
    document.getElementById('transaction-modal').classList.add('active');
    document.getElementById('transaction-form').reset();
    document.querySelector('input[name="date"]').value = new Date().toISOString().split('T')[0];
  }

  /**
   * Close transaction modal
   */
  closeTransactionModal() {
    document.getElementById('transaction-modal').classList.remove('active');
  }

  /**
   * Handle transaction form submission
   */
  async handleTransactionSubmit(e) {
    try {
      const formData = new FormData(e.target);
      const transactionData = Object.fromEntries(formData.entries());

      await transactionService.createTransaction(transactionData);
      
      this.showSuccess('Transaction added successfully!');
      this.closeTransactionModal();
      
      // Reload current page if on dashboard
      if (this.currentPage === 'dashboard') {
        await this.loadDashboard();
      }
    } catch (error) {
      console.error('Error adding transaction:', error);
      this.showError('Failed to add transaction');
    }
  }

  /**
   * Toast notifications
   */
  showSuccess(message) {
    this.showToast(message, 'success');
  }

  showError(message) {
    this.showToast(message, 'error');
  }

  showWarning(message) {
    this.showToast(message, 'warning');
  }

  showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    
    const icons = {
      success: 'fa-check-circle',
      error: 'fa-times-circle',
      warning: 'fa-exclamation-triangle',
      info: 'fa-info-circle'
    };

    const colors = {
      success: 'bg-green-500',
      error: 'bg-red-500',
      warning: 'bg-orange-500',
      info: 'bg-blue-500'
    };

    toast.className = `${colors[type]} text-white px-6 py-3 rounded-lg shadow-lg flex items-center gap-3 animate-slide-in`;
    toast.innerHTML = `
      <i class="fas ${icons[type]}"></i>
      <span>${message}</span>
    `;

    container.appendChild(toast);

    setTimeout(() => {
      toast.classList.add('animate-slide-out');
      setTimeout(() => toast.remove(), 300);
    }, 3000);
  }

  /**
   * Check if first-time user
   */
  checkFirstTimeUser() {
    const isFirstTime = !storageService.getSetting('hasVisited');
    if (isFirstTime) {
      storageService.setSetting('hasVisited', true);
      setTimeout(() => {
        this.showSuccess('Welcome to Alfred Finance! Start by adding your first transaction.');
      }, 500);
    }
  }
}

// Initialize app when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  const app = new AlfredFinance();
  app.init();

  // Make app available globally for debugging
  window.alfredFinance = app;
});

// Add CSS animation
const style = document.createElement('style');
style.textContent = `
  @keyframes slide-in {
    from {
      transform: translateX(100%);
      opacity: 0;
    }
    to {
      transform: translateX(0);
      opacity: 1;
    }
  }
  .animate-slide-in {
    animation: slide-in 0.3s ease-out;
  }
  .animate-slide-out {
    animation: slide-in 0.3s ease-out reverse;
  }
`;
document.head.appendChild(style);
