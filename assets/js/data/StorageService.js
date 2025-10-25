// Alfred Finance - Storage Service
// LocalStorage wrapper for settings and preferences

import CONFIG from '../config.js';

class StorageService {
  constructor() {
    this.prefix = 'alfred_';
  }

  /**
   * Check if LocalStorage is available
   */
  static isAvailable() {
    try {
      const test = '__storage_test__';
      localStorage.setItem(test, test);
      localStorage.removeItem(test);
      return true;
    } catch (e) {
      return false;
    }
  }

  /**
   * Get a value from storage
   */
  get(key) {
    try {
      const item = localStorage.getItem(this.prefix + key);
      if (item === null) return null;
      
      // Try to parse as JSON, fallback to string
      try {
        return JSON.parse(item);
      } catch {
        return item;
      }
    } catch (error) {
      console.error('Failed to get from storage:', error);
      return null;
    }
  }

  /**
   * Set a value in storage
   */
  set(key, value) {
    try {
      const item = typeof value === 'string' ? value : JSON.stringify(value);
      localStorage.setItem(this.prefix + key, item);
      return true;
    } catch (error) {
      console.error('Failed to set in storage:', error);
      return false;
    }
  }

  /**
   * Remove a value from storage
   */
  remove(key) {
    try {
      localStorage.removeItem(this.prefix + key);
      return true;
    } catch (error) {
      console.error('Failed to remove from storage:', error);
      return false;
    }
  }

  /**
   * Clear all Alfred Finance data from storage
   */
  clear() {
    try {
      const keys = Object.keys(localStorage);
      keys.forEach(key => {
        if (key.startsWith(this.prefix)) {
          localStorage.removeItem(key);
        }
      });
      return true;
    } catch (error) {
      console.error('Failed to clear storage:', error);
      return false;
    }
  }

  /**
   * Get all Alfred Finance keys
   */
  getAllKeys() {
    try {
      const keys = Object.keys(localStorage);
      return keys
        .filter(key => key.startsWith(this.prefix))
        .map(key => key.replace(this.prefix, ''));
    } catch (error) {
      console.error('Failed to get all keys:', error);
      return [];
    }
  }

  // ==================== SETTINGS ====================

  /**
   * Get a setting
   */
  getSetting(key, defaultValue = null) {
    const value = this.get(CONFIG.STORAGE.KEYS.USER_SETTINGS + '_' + key);
    return value !== null ? value : defaultValue;
  }

  /**
   * Set a setting
   */
  setSetting(key, value) {
    return this.set(CONFIG.STORAGE.KEYS.USER_SETTINGS + '_' + key, value);
  }

  /**
   * Remove a setting
   */
  removeSetting(key) {
    return this.remove(CONFIG.STORAGE.KEYS.USER_SETTINGS + '_' + key);
  }

  // ==================== THEME ====================

  /**
   * Get theme preference
   */
  getTheme() {
    return this.get(CONFIG.STORAGE.KEYS.THEME) || 'light';
  }

  /**
   * Set theme preference
   */
  setTheme(theme) {
    return this.set(CONFIG.STORAGE.KEYS.THEME, theme);
  }

  // ==================== CURRENCY ====================

  /**
   * Get currency preference
   */
  getCurrency() {
    return this.get(CONFIG.STORAGE.KEYS.CURRENCY) || CONFIG.CURRENCY.DEFAULT;
  }

  /**
   * Set currency preference
   */
  setCurrency(currency) {
    return this.set(CONFIG.STORAGE.KEYS.CURRENCY, currency);
  }

  // ==================== SYNC ====================

  /**
   * Get last sync timestamp
   */
  getLastSync() {
    const timestamp = this.get(CONFIG.STORAGE.KEYS.LAST_SYNC);
    return timestamp ? new Date(timestamp) : null;
  }

  /**
   * Set last sync timestamp
   */
  setLastSync(timestamp = new Date()) {
    return this.set(CONFIG.STORAGE.KEYS.LAST_SYNC, timestamp.toISOString());
  }

  // ==================== API KEYS ====================

  /**
   * Get encrypted API keys
   */
  getAPIKeys() {
    return this.get(CONFIG.STORAGE.KEYS.API_KEYS) || {};
  }

  /**
   * Set encrypted API keys
   */
  setAPIKeys(keys) {
    return this.set(CONFIG.STORAGE.KEYS.API_KEYS, keys);
  }

  /**
   * Get a specific API key
   */
  getAPIKey(service) {
    const keys = this.getAPIKeys();
    return keys[service] || null;
  }

  /**
   * Set a specific API key
   */
  setAPIKey(service, key) {
    const keys = this.getAPIKeys();
    keys[service] = key;
    return this.setAPIKeys(keys);
  }

  // ==================== ONBOARDING ====================

  /**
   * Check if user has completed onboarding
   */
  hasCompletedOnboarding() {
    return this.getSetting('onboarding_completed', false);
  }

  /**
   * Mark onboarding as completed
   */
  setOnboardingCompleted() {
    return this.setSetting('onboarding_completed', true);
  }

  // ==================== UTILITY ====================

  /**
   * Get storage usage estimate
   */
  getStorageSize() {
    try {
      let total = 0;
      for (let key in localStorage) {
        if (localStorage.hasOwnProperty(key) && key.startsWith(this.prefix)) {
          total += localStorage[key].length + key.length;
        }
      }
      return {
        bytes: total,
        kilobytes: (total / 1024).toFixed(2),
        megabytes: (total / 1024 / 1024).toFixed(2)
      };
    } catch (error) {
      console.error('Failed to calculate storage size:', error);
      return null;
    }
  }

  /**
   * Export all storage data
   */
  exportAll() {
    try {
      const data = {};
      this.getAllKeys().forEach(key => {
        data[key] = this.get(key);
      });
      return data;
    } catch (error) {
      console.error('Failed to export storage:', error);
      return null;
    }
  }

  /**
   * Import storage data
   */
  importAll(data) {
    try {
      Object.keys(data).forEach(key => {
        this.set(key, data[key]);
      });
      return true;
    } catch (error) {
      console.error('Failed to import storage:', error);
      return false;
    }
  }
}

// Create and export singleton instance
const storageService = new StorageService();
export default storageService;
