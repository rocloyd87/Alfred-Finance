// Alfred Finance - Transaction Service
// Business logic for transaction management

import CONFIG from '../config.js';
import dbManager from '../data/DatabaseManager.js';

class TransactionService {
  /**
   * Create a new transaction
   */
  async createTransaction(data) {
    try {
      // Validate required fields
      if (!data.type || !data.amount || !data.date || !data.category) {
        throw new Error('Missing required fields');
      }

      // Parse and validate amount
      const amount = parseFloat(data.amount);
      if (isNaN(amount) || amount <= 0) {
        throw new Error('Invalid amount');
      }

      // Parse date
      const date = new Date(data.date);
      if (isNaN(date.getTime())) {
        throw new Error('Invalid date');
      }

      // Create transaction object
      const transaction = {
        type: data.type,
        amount: amount,
        date: date,
        category: data.category,
        subcategory: data.subcategory || '',
        description: data.description || '',
        account: data.account || 'Cash',
        payee: data.payee || '',
        tags: data.tags || [],
        receiptUrl: data.receiptUrl || '',
        aiCategorized: data.aiCategorized || false,
        recurring: data.recurring || false,
        recurringConfig: data.recurringConfig || null
      };

      // Save to database
      const id = await dbManager.addTransaction(transaction);
      
      console.log('✓ Transaction created:', id);
      return id;
    } catch (error) {
      console.error('❌ Failed to create transaction:', error);
      throw error;
    }
  }

  /**
   * Get all transactions
   */
  async getAllTransactions() {
    try {
      return await dbManager.getAllTransactions();
    } catch (error) {
      console.error('❌ Failed to get transactions:', error);
      return [];
    }
  }

  /**
   * Get recent transactions
   */
  async getRecentTransactions(limit = 10) {
    try {
      const transactions = await dbManager.getAllTransactions();
      return transactions.slice(0, limit);
    } catch (error) {
      console.error('❌ Failed to get recent transactions:', error);
      return [];
    }
  }

  /**
   * Get transactions by date range
   */
  async getTransactionsByDateRange(startDate, endDate) {
    try {
      return await dbManager.getTransactionsByDateRange(startDate, endDate);
    } catch (error) {
      console.error('❌ Failed to get transactions by date range:', error);
      return [];
    }
  }

  /**
   * Get transactions by type
   */
  async getTransactionsByType(type) {
    try {
      return await dbManager.getTransactionsByType(type);
    } catch (error) {
      console.error('❌ Failed to get transactions by type:', error);
      return [];
    }
  }

  /**
   * Get transactions by category
   */
  async getTransactionsByCategory(category) {
    try {
      return await dbManager.getTransactionsByCategory(category);
    } catch (error) {
      console.error('❌ Failed to get transactions by category:', error);
      return [];
    }
  }

  /**
   * Update a transaction
   */
  async updateTransaction(id, updates) {
    try {
      await dbManager.updateTransaction(id, updates);
      console.log('✓ Transaction updated:', id);
      return true;
    } catch (error) {
      console.error('❌ Failed to update transaction:', error);
      throw error;
    }
  }

  /**
   * Delete a transaction
   */
  async deleteTransaction(id) {
    try {
      await dbManager.deleteTransaction(id);
      console.log('✓ Transaction deleted:', id);
      return true;
    } catch (error) {
      console.error('❌ Failed to delete transaction:', error);
      throw error;
    }
  }

  /**
   * Search transactions
   */
  async searchTransactions(query) {
    try {
      return await dbManager.searchTransactions(query);
    } catch (error) {
      console.error('❌ Failed to search transactions:', error);
      return [];
    }
  }

  // ==================== STATISTICS ====================

  /**
   * Get statistics for a date range
   */
  async getStatistics(startDate, endDate) {
    try {
      const transactions = await this.getTransactionsByDateRange(startDate, endDate);
      
      let totalIncome = 0;
      let totalExpenses = 0;
      let transactionCount = 0;

      transactions.forEach(t => {
        if (t.type === 'income') {
          totalIncome += t.amount;
        } else if (t.type === 'expense') {
          totalExpenses += t.amount;
        }
        transactionCount++;
      });

      const balance = totalIncome - totalExpenses;
      const averageExpense = transactionCount > 0 ? totalExpenses / transactions.filter(t => t.type === 'expense').length : 0;

      return {
        totalIncome,
        totalExpenses,
        balance,
        transactionCount,
        averageExpense,
        savingsRate: totalIncome > 0 ? (balance / totalIncome) * 100 : 0
      };
    } catch (error) {
      console.error('❌ Failed to get statistics:', error);
      return {
        totalIncome: 0,
        totalExpenses: 0,
        balance: 0,
        transactionCount: 0,
        averageExpense: 0,
        savingsRate: 0
      };
    }
  }

  /**
   * Get expenses by category
   */
  async getExpensesByCategory(startDate, endDate) {
    try {
      const transactions = await this.getTransactionsByDateRange(startDate, endDate);
      const expenses = transactions.filter(t => t.type === 'expense');
      
      const byCategory = {};
      expenses.forEach(t => {
        if (!byCategory[t.category]) {
          byCategory[t.category] = {
            category: t.category,
            amount: 0,
            count: 0
          };
        }
        byCategory[t.category].amount += t.amount;
        byCategory[t.category].count++;
      });

      return Object.values(byCategory)
        .sort((a, b) => b.amount - a.amount);
    } catch (error) {
      console.error('❌ Failed to get expenses by category:', error);
      return [];
    }
  }

  /**
   * Get income by category
   */
  async getIncomeByCategory(startDate, endDate) {
    try {
      const transactions = await this.getTransactionsByDateRange(startDate, endDate);
      const income = transactions.filter(t => t.type === 'income');
      
      const byCategory = {};
      income.forEach(t => {
        if (!byCategory[t.category]) {
          byCategory[t.category] = {
            category: t.category,
            amount: 0,
            count: 0
          };
        }
        byCategory[t.category].amount += t.amount;
        byCategory[t.category].count++;
      });

      return Object.values(byCategory)
        .sort((a, b) => b.amount - a.amount);
    } catch (error) {
      console.error('❌ Failed to get income by category:', error);
      return [];
    }
  }

  /**
   * Get monthly summary
   */
  async getMonthlySummary(year, month) {
    try {
      const startDate = new Date(year, month, 1);
      const endDate = new Date(year, month + 1, 0);
      
      return await this.getStatistics(startDate, endDate);
    } catch (error) {
      console.error('❌ Failed to get monthly summary:', error);
      return null;
    }
  }

  /**
   * Get yearly summary
   */
  async getYearlySummary(year) {
    try {
      const startDate = new Date(year, 0, 1);
      const endDate = new Date(year, 11, 31);
      
      return await this.getStatistics(startDate, endDate);
    } catch (error) {
      console.error('❌ Failed to get yearly summary:', error);
      return null;
    }
  }

  // ==================== FORMATTING ====================

  /**
   * Format currency
   */
  formatCurrency(amount) {
    try {
      return new Intl.NumberFormat(CONFIG.CURRENCY.LOCALE, {
        style: 'currency',
        currency: CONFIG.CURRENCY.DEFAULT,
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      }).format(amount);
    } catch (error) {
      return `${CONFIG.CURRENCY.SYMBOL}${amount.toFixed(2)}`;
    }
  }

  /**
   * Format date
   */
  formatDate(date) {
    try {
      if (!(date instanceof Date)) {
        date = new Date(date);
      }
      return date.toLocaleDateString(CONFIG.CURRENCY.LOCALE, {
        year: 'numeric',
        month: 'short',
        day: 'numeric'
      });
    } catch (error) {
      return date.toString();
    }
  }

  /**
   * Format date and time
   */
  formatDateTime(date) {
    try {
      if (!(date instanceof Date)) {
        date = new Date(date);
      }
      return date.toLocaleString(CONFIG.CURRENCY.LOCALE, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch (error) {
      return date.toString();
    }
  }

  // ==================== VALIDATION ====================

  /**
   * Validate transaction data
   */
  validateTransaction(data) {
    const errors = [];

    if (!data.type) {
      errors.push('Transaction type is required');
    } else if (!['income', 'expense', 'transfer'].includes(data.type)) {
      errors.push('Invalid transaction type');
    }

    if (!data.amount) {
      errors.push('Amount is required');
    } else {
      const amount = parseFloat(data.amount);
      if (isNaN(amount) || amount <= 0) {
        errors.push('Amount must be a positive number');
      }
    }

    if (!data.date) {
      errors.push('Date is required');
    } else {
      const date = new Date(data.date);
      if (isNaN(date.getTime())) {
        errors.push('Invalid date format');
      }
    }

    if (!data.category) {
      errors.push('Category is required');
    }

    return {
      isValid: errors.length === 0,
      errors
    };
  }

  // ==================== UTILITY ====================

  /**
   * Get unique categories
   */
  async getUniqueCategories() {
    try {
      const transactions = await this.getAllTransactions();
      const categories = new Set();
      transactions.forEach(t => categories.add(t.category));
      return Array.from(categories).sort();
    } catch (error) {
      console.error('❌ Failed to get unique categories:', error);
      return [];
    }
  }

  /**
   * Get unique accounts
   */
  async getUniqueAccounts() {
    try {
      const transactions = await this.getAllTransactions();
      const accounts = new Set();
      transactions.forEach(t => accounts.add(t.account));
      return Array.from(accounts).sort();
    } catch (error) {
      console.error('❌ Failed to get unique accounts:', error);
      return [];
    }
  }

  /**
   * Get unique payees
   */
  async getUniquePayees() {
    try {
      const transactions = await this.getAllTransactions();
      const payees = new Set();
      transactions.forEach(t => {
        if (t.payee) payees.add(t.payee);
      });
      return Array.from(payees).sort();
    } catch (error) {
      console.error('❌ Failed to get unique payees:', error);
      return [];
    }
  }
}

// Create and export singleton instance
const transactionService = new TransactionService();
export default transactionService;
