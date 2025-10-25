// Alfred Finance - Database Manager
// IndexedDB wrapper using Dexie.js

import CONFIG from '../config.js';

class DatabaseManager {
  constructor() {
    this.db = null;
    this.isInitialized = false;
  }

  /**
   * Initialize the database
   */
  async initialize() {
    try {
      console.log('📊 Initializing database...');

      // Create Dexie database instance
      this.db = new Dexie(CONFIG.DB_NAME);

      // Define schema
      this.db.version(CONFIG.DB_VERSION).stores({
        transactions: '++id, date, type, category, amount, account, syncStatus, createdAt',
        investments: '++id, symbol, type, market, createdAt',
        debts: '++id, type, dueDate, createdAt',
        budgets: '++id, category, period, createdAt',
        aiInsights: '++id, type, priority, createdAt, dismissed',
        settings: 'id'
      });

      // Open database
      await this.db.open();

      this.isInitialized = true;
      console.log('✓ Database initialized successfully');
      
      return true;
    } catch (error) {
      console.error('❌ Database initialization failed:', error);
      throw error;
    }
  }

  /**
   * Check if database is initialized
   */
  ensureInitialized() {
    if (!this.isInitialized) {
      throw new Error('Database not initialized. Call initialize() first.');
    }
  }

  // ==================== TRANSACTIONS ====================

  /**
   * Add a new transaction
   */
  async addTransaction(transaction) {
    this.ensureInitialized();
    try {
      const id = await this.db.transactions.add({
        ...transaction,
        createdAt: new Date(),
        updatedAt: new Date(),
        syncStatus: 'synced'
      });
      console.log('✓ Transaction added:', id);
      return id;
    } catch (error) {
      console.error('❌ Failed to add transaction:', error);
      throw error;
    }
  }

  /**
   * Get all transactions
   */
  async getAllTransactions() {
    this.ensureInitialized();
    try {
      const transactions = await this.db.transactions
        .orderBy('date')
        .reverse()
        .toArray();
      return transactions;
    } catch (error) {
      console.error('❌ Failed to get transactions:', error);
      return [];
    }
  }

  /**
   * Get transactions by date range
   */
  async getTransactionsByDateRange(startDate, endDate) {
    this.ensureInitialized();
    try {
      const transactions = await this.db.transactions
        .where('date')
        .between(startDate, endDate, true, true)
        .toArray();
      return transactions;
    } catch (error) {
      console.error('❌ Failed to get transactions by date range:', error);
      return [];
    }
  }

  /**
   * Get transactions by type
   */
  async getTransactionsByType(type) {
    this.ensureInitialized();
    try {
      const transactions = await this.db.transactions
        .where('type')
        .equals(type)
        .toArray();
      return transactions;
    } catch (error) {
      console.error('❌ Failed to get transactions by type:', error);
      return [];
    }
  }

  /**
   * Get transactions by category
   */
  async getTransactionsByCategory(category) {
    this.ensureInitialized();
    try {
      const transactions = await this.db.transactions
        .where('category')
        .equals(category)
        .toArray();
      return transactions;
    } catch (error) {
      console.error('❌ Failed to get transactions by category:', error);
      return [];
    }
  }

  /**
   * Update a transaction
   */
  async updateTransaction(id, updates) {
    this.ensureInitialized();
    try {
      await this.db.transactions.update(id, {
        ...updates,
        updatedAt: new Date()
      });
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
    this.ensureInitialized();
    try {
      await this.db.transactions.delete(id);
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
    this.ensureInitialized();
    try {
      const lowerQuery = query.toLowerCase();
      const transactions = await this.db.transactions
        .filter(t => 
          (t.description && t.description.toLowerCase().includes(lowerQuery)) ||
          (t.payee && t.payee.toLowerCase().includes(lowerQuery)) ||
          (t.category && t.category.toLowerCase().includes(lowerQuery))
        )
        .toArray();
      return transactions;
    } catch (error) {
      console.error('❌ Failed to search transactions:', error);
      return [];
    }
  }

  // ==================== INVESTMENTS ====================

  async addInvestment(investment) {
    this.ensureInitialized();
    try {
      const id = await this.db.investments.add({
        ...investment,
        createdAt: new Date(),
        updatedAt: new Date()
      });
      return id;
    } catch (error) {
      console.error('❌ Failed to add investment:', error);
      throw error;
    }
  }

  async getAllInvestments() {
    this.ensureInitialized();
    try {
      return await this.db.investments.toArray();
    } catch (error) {
      console.error('❌ Failed to get investments:', error);
      return [];
    }
  }

  // ==================== DEBTS ====================

  async addDebt(debt) {
    this.ensureInitialized();
    try {
      const id = await this.db.debts.add({
        ...debt,
        createdAt: new Date(),
        updatedAt: new Date()
      });
      return id;
    } catch (error) {
      console.error('❌ Failed to add debt:', error);
      throw error;
    }
  }

  async getAllDebts() {
    this.ensureInitialized();
    try {
      return await this.db.debts.toArray();
    } catch (error) {
      console.error('❌ Failed to get debts:', error);
      return [];
    }
  }

  // ==================== BUDGETS ====================

  async addBudget(budget) {
    this.ensureInitialized();
    try {
      const id = await this.db.budgets.add({
        ...budget,
        createdAt: new Date(),
        updatedAt: new Date()
      });
      return id;
    } catch (error) {
      console.error('❌ Failed to add budget:', error);
      throw error;
    }
  }

  async getAllBudgets() {
    this.ensureInitialized();
    try {
      return await this.db.budgets.toArray();
    } catch (error) {
      console.error('❌ Failed to get budgets:', error);
      return [];
    }
  }

  // ==================== SETTINGS ====================

  async getSetting(key) {
    this.ensureInitialized();
    try {
      const setting = await this.db.settings.get(key);
      return setting ? setting.value : null;
    } catch (error) {
      console.error('❌ Failed to get setting:', error);
      return null;
    }
  }

  async setSetting(key, value) {
    this.ensureInitialized();
    try {
      await this.db.settings.put({
        id: key,
        value: value,
        updatedAt: new Date()
      });
      return true;
    } catch (error) {
      console.error('❌ Failed to set setting:', error);
      throw error;
    }
  }

  // ==================== UTILITY ====================

  /**
   * Get database size (estimated)
   */
  async getDatabaseSize() {
    this.ensureInitialized();
    try {
      if (navigator.storage && navigator.storage.estimate) {
        const estimate = await navigator.storage.estimate();
        return {
          usage: estimate.usage,
          quota: estimate.quota,
          percentage: ((estimate.usage / estimate.quota) * 100).toFixed(2)
        };
      }
      return null;
    } catch (error) {
      console.error('❌ Failed to get database size:', error);
      return null;
    }
  }

  /**
   * Clear all data (use with caution!)
   */
  async clearAllData() {
    this.ensureInitialized();
    try {
      await Promise.all([
        this.db.transactions.clear(),
        this.db.investments.clear(),
        this.db.debts.clear(),
        this.db.budgets.clear(),
        this.db.aiInsights.clear(),
        this.db.settings.clear()
      ]);
      console.log('✓ All data cleared');
      return true;
    } catch (error) {
      console.error('❌ Failed to clear data:', error);
      throw error;
    }
  }

  /**
   * Export all data
   */
  async exportData() {
    this.ensureInitialized();
    try {
      const data = {
        transactions: await this.db.transactions.toArray(),
        investments: await this.db.investments.toArray(),
        debts: await this.db.debts.toArray(),
        budgets: await this.db.budgets.toArray(),
        settings: await this.db.settings.toArray(),
        exportDate: new Date().toISOString(),
        version: CONFIG.VERSION
      };
      return data;
    } catch (error) {
      console.error('❌ Failed to export data:', error);
      throw error;
    }
  }

  /**
   * Import data
   */
  async importData(data) {
    this.ensureInitialized();
    try {
      if (data.transactions) await this.db.transactions.bulkAdd(data.transactions);
      if (data.investments) await this.db.investments.bulkAdd(data.investments);
      if (data.debts) await this.db.debts.bulkAdd(data.debts);
      if (data.budgets) await this.db.budgets.bulkAdd(data.budgets);
      if (data.settings) await this.db.settings.bulkPut(data.settings);
      
      console.log('✓ Data imported successfully');
      return true;
    } catch (error) {
      console.error('❌ Failed to import data:', error);
      throw error;
    }
  }
}

// Create and export singleton instance
const dbManager = new DatabaseManager();
export default dbManager;
