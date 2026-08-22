// Alfred Finance - OCR Integration
// Client for the self-hosted PaddleOCR module (services/ocr).
//
// The service does the reading and the structural parsing; this file owns the
// Alfred-specific mapping: parsed documents in, transaction records out.

import CONFIG from '../config.js';
import storageService from '../data/StorageService.js';

// Merchant / description keywords mapped to Alfred's expense categories.
// First match wins, so put the specific patterns above the generic ones.
const CATEGORY_HINTS = [
  { category: 'Food & Dining', keywords: ['jollibee', 'mcdo', 'mcdonald', 'chowking', 'greenwich', 'mang inasal', 'kfc', 'starbucks', 'restaurant', 'cafe', 'coffee', 'bakery', 'pizza', 'grabfood', 'foodpanda', 'canteen', 'eatery', 'carinderia'] },
  { category: 'Transportation', keywords: ['grab', 'angkas', 'joyride', 'taxi', 'shell', 'petron', 'caltex', 'phoenix', 'seaoil', 'gasoline', 'fuel', 'parking', 'toll', 'slex', 'nlex', 'ceres', 'jeepney', 'tricycle', 'airlines', 'cebu pacific', 'philippine airlines'] },
  { category: 'Bills & Utilities', keywords: ['meralco', 'maynilad', 'manila water', 'globe', 'smart', 'pldt', 'converge', 'sky cable', 'dito', 'electric', 'water district', 'internet', 'postpaid', 'load', 'utility'] },
  { category: 'Healthcare', keywords: ['mercury drug', 'watsons', 'rose pharmacy', 'southstar', 'pharmacy', 'hospital', 'clinic', 'medical', 'dental', 'laboratory', 'philhealth', 'maxicare', 'intellicare'] },
  { category: 'Shopping', keywords: ['sm ', 'robinsons', 'puregold', 'savemore', 'landers', 's&r', 'lazada', 'shopee', 'uniqlo', 'ace hardware', 'wilcon', 'department store', 'supermarket', 'grocery', 'mini stop', '7-eleven', 'alfamart'] },
  { category: 'Entertainment', keywords: ['netflix', 'spotify', 'disney', 'youtube premium', 'cinema', 'steam', 'playstation', 'concert', 'resort', 'hotel', 'airbnb'] },
  { category: 'Education', keywords: ['tuition', 'school', 'university', 'college', 'bookstore', 'national book', 'review center', 'training', 'seminar'] },
  { category: 'Insurance', keywords: ['insurance', 'sun life', 'pru life', 'axa', 'manulife', 'bpi aia', 'premium payment'] },
  { category: 'Housing', keywords: ['rent', 'rental', 'association dues', 'condo dues', 'homeowners', 'bria', 'amortization'] },
  { category: 'Personal Care', keywords: ['salon', 'barber', 'spa', 'massage', 'beauty', 'cosmetics'] }
];

// Income-side hints, used when a statement row is classified as a credit.
const INCOME_HINTS = [
  { category: 'Salary', keywords: ['salary', 'payroll', 'allotment', 'elink', 'wages', 'compensation'] },
  { category: 'Investment Returns', keywords: ['dividend', 'interest earned', 'coupon', 'maturity', 'redemption'] },
  { category: 'Business', keywords: ['sales', 'client payment', 'invoice payment'] },
  { category: 'Freelance', keywords: ['freelance', 'commission', 'consulting', 'upwork', 'fiverr'] }
];

class OcrError extends Error {
  constructor(message, { status = null, cause = null } = {}) {
    super(message);
    this.name = 'OcrError';
    this.status = status;
    this.cause = cause;
  }
}

class OcrService {
  constructor() {
    this.serviceKey = 'ocr';
  }

  // ==================== CONFIGURATION ====================

  /**
   * Base URL of the OCR module, e.g. https://ocr.yourdomain.com
   * The value saved in settings always wins over the build-time default.
   */
  getBaseUrl() {
    const stored = storageService.get(CONFIG.STORAGE.KEYS.OCR_BASE_URL);
    const url = stored || CONFIG.API.OCR.BASE_URL || '';
    return url.replace(/\/+$/, '');
  }

  setBaseUrl(url) {
    const cleaned = (url || '').trim().replace(/\/+$/, '');
    if (cleaned && !/^https?:\/\//i.test(cleaned)) {
      throw new OcrError('The OCR URL must start with http:// or https://');
    }
    return storageService.set(CONFIG.STORAGE.KEYS.OCR_BASE_URL, cleaned);
  }

  getApiKey() {
    return storageService.getAPIKey(this.serviceKey);
  }

  setApiKey(key) {
    return storageService.setAPIKey(this.serviceKey, (key || '').trim());
  }

  /**
   * True when both the URL and the key are present.
   */
  isConfigured() {
    return Boolean(this.getBaseUrl() && this.getApiKey());
  }

  // ==================== TRANSPORT ====================

  async _post(endpoint, formData, { timeoutMs } = {}) {
    const baseUrl = this.getBaseUrl();
    const apiKey = this.getApiKey();

    if (!baseUrl) {
      throw new OcrError('OCR service URL is not set. Add it in Settings.');
    }
    if (!apiKey) {
      throw new OcrError('OCR API key is not set. Add it in Settings.');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs || CONFIG.API.OCR.TIMEOUT_MS);

    try {
      const response = await fetch(baseUrl + endpoint, {
        method: 'POST',
        headers: { 'X-API-Key': apiKey },
        body: formData,
        signal: controller.signal
      });

      if (!response.ok) {
        let detail = `Request failed with status ${response.status}`;
        try {
          const payload = await response.json();
          if (payload && payload.detail) detail = payload.detail;
        } catch (_) {
          // Non-JSON error body (e.g. a proxy error page); keep the status text.
        }
        throw new OcrError(detail, { status: response.status });
      }

      return await response.json();
    } catch (error) {
      if (error.name === 'AbortError') {
        throw new OcrError('OCR timed out. Try a smaller file or fewer pages.');
      }
      if (error instanceof OcrError) throw error;
      // A CORS rejection and an offline VPS look identical from the browser.
      throw new OcrError(
        'Could not reach the OCR service. Check the URL, that the VPS is up, and that this origin is in ALFRED_OCR_CORS_ORIGINS.',
        { cause: error }
      );
    } finally {
      clearTimeout(timer);
    }
  }

  _validateFile(file) {
    if (!file) {
      throw new OcrError('No file selected.');
    }
    const limitBytes = CONFIG.API.OCR.MAX_UPLOAD_MB * 1024 * 1024;
    if (file.size > limitBytes) {
      throw new OcrError(`File is larger than the ${CONFIG.API.OCR.MAX_UPLOAD_MB} MB limit.`);
    }
    return file;
  }

  // ==================== API CALLS ====================

  /**
   * Liveness probe. Unauthenticated, so it also works before a key is saved.
   */
  async checkHealth() {
    const baseUrl = this.getBaseUrl();
    if (!baseUrl) throw new OcrError('OCR service URL is not set.');

    try {
      const response = await fetch(baseUrl + CONFIG.API.OCR.ENDPOINTS.HEALTH, { method: 'GET' });
      if (!response.ok) {
        throw new OcrError(`Health check failed with status ${response.status}`, { status: response.status });
      }
      return await response.json();
    } catch (error) {
      if (error instanceof OcrError) throw error;
      throw new OcrError('OCR service is unreachable.', { cause: error });
    }
  }

  /**
   * Raw text extraction for callers doing their own parsing.
   */
  async extractText(file, { includeBlocks = false } = {}) {
    this._validateFile(file);
    const form = new FormData();
    form.append('file', file);
    form.append('include_blocks', String(includeBlocks));
    return this._post(CONFIG.API.OCR.ENDPOINTS.TEXT, form);
  }

  /**
   * Scan a receipt and return the parsed document plus OCR metadata.
   */
  async scanReceipt(file, { includeLines = false, referenceDate = null } = {}) {
    this._validateFile(file);
    const form = new FormData();
    form.append('file', file);
    form.append('include_lines', String(includeLines));
    if (referenceDate) form.append('reference_date', referenceDate);
    return this._post(CONFIG.API.OCR.ENDPOINTS.RECEIPT, form);
  }

  /**
   * Scan a bank or e-wallet statement.
   */
  async scanStatement(file, { bank = '', includeText = false, referenceDate = null } = {}) {
    this._validateFile(file);
    const form = new FormData();
    form.append('file', file);
    if (bank) form.append('bank', bank);
    form.append('include_text', String(includeText));
    if (referenceDate) form.append('reference_date', referenceDate);
    return this._post(CONFIG.API.OCR.ENDPOINTS.STATEMENT, form);
  }

  // ==================== MAPPING TO TRANSACTIONS ====================

  /**
   * Guess an Alfred category from free text. Returns null when nothing matches
   * so the caller can fall back to "Other Expenses" or ask the user.
   */
  suggestCategory(text, type = 'expense') {
    if (!text) return null;
    const haystack = text.toLowerCase();
    const hints = type === 'income' ? INCOME_HINTS : CATEGORY_HINTS;
    for (const hint of hints) {
      if (hint.keywords.some(keyword => haystack.includes(keyword))) {
        return hint.category;
      }
    }
    return null;
  }

  /**
   * Turn a parsed receipt into the payload TransactionService.createTransaction
   * expects. Nothing is saved here - the caller shows it for review first.
   */
  receiptToTransaction(receipt, { account = 'Cash' } = {}) {
    if (!receipt) throw new OcrError('No receipt data to convert.');

    const merchant = receipt.merchant || '';
    const category = this.suggestCategory(merchant, 'expense') || 'Other Expenses';
    const confidence = receipt.field_confidence || {};

    // A receipt with no total cannot become a transaction unattended.
    const needsReview =
      receipt.total === null ||
      receipt.total === undefined ||
      (confidence.total || 0) < CONFIG.API.OCR.REVIEW_CONFIDENCE_THRESHOLD ||
      (receipt.warnings || []).length > 0;

    return {
      type: 'expense',
      amount: receipt.total,
      date: receipt.date || new Date().toISOString().split('T')[0],
      category,
      subcategory: '',
      description: this._buildDescription(receipt),
      account: receipt.payment_method || account,
      payee: merchant,
      tags: ['ocr'],
      aiCategorized: true,
      // Consumed by the review UI, not persisted by TransactionService.
      _meta: {
        source: 'ocr:receipt',
        needsReview,
        confidence,
        warnings: receipt.warnings || [],
        invoiceNumber: receipt.invoice_number || null,
        tin: receipt.tin || null,
        vat: receipt.vat ?? null,
        lineItems: receipt.line_items || []
      }
    };
  }

  _buildDescription(receipt) {
    const items = receipt.line_items || [];
    if (items.length === 0) return receipt.invoice_number ? `Ref ${receipt.invoice_number}` : '';
    const names = items.slice(0, 3).map(item => item.description).join(', ');
    return items.length > 3 ? `${names} +${items.length - 3} more` : names;
  }

  /**
   * Turn parsed statement rows into transaction payloads.
   * Rows without a usable date or amount are returned in `skipped` rather than
   * silently dropped, so the review screen can show what was not imported.
   */
  statementToTransactions(statement, { account = null } = {}) {
    if (!statement) throw new OcrError('No statement data to convert.');

    const accountName = account || statement.bank_label || statement.bank || 'Bank Account';
    const transactions = [];
    const skipped = [];

    for (const row of statement.rows || []) {
      if (!row.date || !row.amount) {
        skipped.push({ row, reason: !row.date ? 'No date could be read' : 'No amount could be read' });
        continue;
      }

      const type = row.direction === 'credit' ? 'income' : 'expense';
      const fallback = type === 'income' ? 'Other Income' : 'Other Expenses';

      transactions.push({
        type,
        amount: Math.abs(row.amount),
        date: row.date,
        category: this.suggestCategory(row.description, type) || fallback,
        subcategory: '',
        description: row.description,
        account: accountName,
        payee: row.description,
        tags: ['ocr', 'statement'],
        aiCategorized: true,
        _meta: {
          source: 'ocr:statement',
          bank: statement.bank || null,
          balance: row.balance ?? null,
          confidence: { row: row.confidence },
          needsReview: row.confidence < CONFIG.API.OCR.REVIEW_CONFIDENCE_THRESHOLD,
          // Stable enough to spot a statement imported twice.
          dedupeKey: `${statement.bank || 'unknown'}|${row.date}|${Math.abs(row.amount).toFixed(2)}|${(row.description || '').slice(0, 24).toLowerCase()}`
        }
      });
    }

    return { transactions, skipped, summary: {
      bank: statement.bank_label || statement.bank || null,
      periodStart: statement.period_start || null,
      periodEnd: statement.period_end || null,
      totalCredits: statement.total_credits || 0,
      totalDebits: statement.total_debits || 0,
      recognised: transactions.length,
      skipped: skipped.length
    } };
  }

  /**
   * Drop rows that match a transaction already in the database.
   * `existing` is any array of stored transactions.
   */
  filterDuplicates(candidates, existing = []) {
    const seen = new Set(
      existing.map(t => {
        const date = t.date instanceof Date ? t.date.toISOString().split('T')[0] : String(t.date).split('T')[0];
        return `${date}|${Math.abs(Number(t.amount)).toFixed(2)}|${(t.payee || t.description || '').slice(0, 24).toLowerCase()}`;
      })
    );

    const unique = [];
    const duplicates = [];
    for (const candidate of candidates) {
      const key = `${candidate.date}|${Math.abs(candidate.amount).toFixed(2)}|${(candidate.payee || candidate.description || '').slice(0, 24).toLowerCase()}`;
      if (seen.has(key)) {
        duplicates.push(candidate);
      } else {
        seen.add(key);
        unique.push(candidate);
      }
    }
    return { unique, duplicates };
  }
}

const ocrService = new OcrService();
export default ocrService;
export { OcrError };
