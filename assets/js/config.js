// Alfred Finance - Configuration Constants
// Version 1.0

const CONFIG = {
  // Application Info
  APP_NAME: 'Alfred Finance',
  VERSION: '1.0.0',
  DB_NAME: 'AlfredFinanceDB',
  DB_VERSION: 1,

  // API Configuration
  API: {
    GEMINI: {
      BASE_URL: 'https://generativelanguage.googleapis.com/v1beta',
      MODEL: 'gemini-1.5-flash',
      RATE_LIMITS: {
        RPM: 60,
        RPD: 1500,
        TOKENS_PER_DAY: 1000000
      }
    },
    PSE: {
      PHISIX_URL: 'https://phisix-api4.appspot.com/stocks.json',
      UPDATE_INTERVAL: 900000 // 15 minutes
    },
    CRYPTO: {
      COINGECKO_URL: 'https://api.coingecko.com/api/v3',
      RATE_LIMIT: 50 // calls per minute
    },
    EXCHANGE_RATE: {
      URL: 'https://api.exchangerate-api.com/v4/latest/PHP'
    },
    // Self-hosted PaddleOCR module. BASE_URL is a placeholder until the user
    // points it at their own VPS in settings; the stored value always wins.
    OCR: {
      BASE_URL: '',
      ENDPOINTS: {
        HEALTH: '/health',
        TEXT: '/v1/ocr/text',
        RECEIPT: '/v1/ocr/receipt',
        STATEMENT: '/v1/ocr/statement'
      },
      // A scanned multi-page statement on a shared vCPU can run past a minute.
      TIMEOUT_MS: 180000,
      MAX_UPLOAD_MB: 15,
      // Below this the client should ask the user to confirm before saving.
      REVIEW_CONFIDENCE_THRESHOLD: 0.75,
      BANKS: [
        { value: '', label: 'Auto-detect' },
        { value: 'BPI', label: 'BPI' },
        { value: 'BDO', label: 'BDO' },
        { value: 'UNIONBANK', label: 'UnionBank (incl. legacy Citi)' },
        { value: 'METROBANK', label: 'Metrobank' },
        { value: 'RCBC', label: 'RCBC' },
        { value: 'SECURITYBANK', label: 'Security Bank' },
        { value: 'GCASH', label: 'GCash' },
        { value: 'MAYA', label: 'Maya' }
      ]
    }
  },

  // Currency Settings
  CURRENCY: {
    DEFAULT: 'PHP',
    SYMBOL: 'â‚±',
    LOCALE: 'en-PH'
  },

  // Date Settings
  DATE: {
    FORMAT: 'YYYY-MM-DD',
    DISPLAY_FORMAT: 'MMM DD, YYYY',
    TIMEZONE: 'Asia/Manila'
  },

  // Transaction Categories
  CATEGORIES: {
    INCOME: [
      'Salary',
      'Business',
      'Freelance',
      'Investment Returns',
      'Gifts',
      'Other Income'
    ],
    EXPENSE: [
      'Food & Dining',
      'Transportation',
      'Shopping',
      'Bills & Utilities',
      'Healthcare',
      'Entertainment',
      'Education',
      'Insurance',
      'Housing',
      'Personal Care',
      'Gifts & Donations',
      'Other Expenses'
    ]
  },

  // Investment Types
  INVESTMENT_TYPES: [
    { value: 'stock', label: 'Stock (PSE)' },
    { value: 'mutualfund', label: 'Mutual Fund' },
    { value: 'indexfund', label: 'Index Fund' },
    { value: 'crypto', label: 'Cryptocurrency' },
    { value: 'other', label: 'Other' }
  ],

  // Debt Types
  DEBT_TYPES: [
    { value: 'creditcard', label: 'Credit Card' },
    { value: 'loan', label: 'Personal Loan' },
    { value: 'mortgage', label: 'Mortgage' },
    { value: 'other', label: 'Other Debt' }
  ],

  // Budget Periods
  BUDGET_PERIODS: [
    { value: 'weekly', label: 'Weekly' },
    { value: 'monthly', label: 'Monthly' },
    { value: 'yearly', label: 'Yearly' }
  ],

  // Security Settings
  SECURITY: {
    SESSION_TIMEOUT: 900000, // 15 minutes
    PASSWORD_MIN_LENGTH: 8,
    ENCRYPTION_ALGORITHM: 'AES',
    KEY_SIZE: 256
  },

  // Storage Settings
  STORAGE: {
    KEYS: {
      USER_SETTINGS: 'alfred_settings',
      THEME: 'alfred_theme',
      CURRENCY: 'alfred_currency',
      LAST_SYNC: 'alfred_last_sync',
      API_KEYS: 'alfred_api_keys',
      OCR_BASE_URL: 'alfred_ocr_base_url'
    }
  },

  // UI Settings
  UI: {
    ITEMS_PER_PAGE: 25,
    CHART_COLORS: [
      '#3b82f6', // blue
      '#10b981', // green
      '#f59e0b', // amber
      '#ef4444', // red
      '#8b5cf6', // violet
      '#ec4899', // pink
      '#06b6d4', // cyan
      '#f97316'  // orange
    ],
    THEMES: ['light', 'dark', 'auto']
  },

  // Offline Settings
  OFFLINE: {
    CACHE_NAME: 'alfred-finance-v1',
    CACHE_URLS: [
      '/',
      '/index.html',
      '/pages/dashboard.html',
      '/assets/css/main.css',
      '/assets/js/app.js'
    ]
  }
};

// Freeze configuration to prevent modifications
Object.freeze(CONFIG);

export default CONFIG;
