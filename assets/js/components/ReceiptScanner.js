// Alfred Finance - Receipt & Statement Scanner
// UI for the self-hosted OCR module. Builds its own modal so the whole flow -
// pick file, scan, review, save - lives in one place.
//
// Nothing is written to the database without an explicit confirmation step.
// OCR output is a suggestion, and the review screen is where it becomes data.

import CONFIG from '../config.js';
import ocrService, { OcrError } from '../integrations/OcrService.js';
import transactionService from '../services/TransactionService.js';

const MODAL_ID = 'ocr-scanner-modal';

/**
 * Escape text before putting it in innerHTML. OCR output is attacker-influenced
 * in the sense that it is whatever was printed on the paper.
 */
function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatPeso(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  return transactionService.formatCurrency(Number(value));
}

class ReceiptScanner {
  constructor() {
    this.mode = 'receipt';
    this.modal = null;
    this.onSaved = null;
    this.state = { file: null, scanning: false, result: null };
  }

  // ==================== LIFECYCLE ====================

  /**
   * @param {'receipt'|'statement'} mode
   * @param {{onSaved?: Function}} options callback after a successful save
   */
  open(mode = 'receipt', { onSaved = null } = {}) {
    this.mode = mode === 'statement' ? 'statement' : 'receipt';
    this.onSaved = onSaved;
    this.state = { file: null, scanning: false, result: null };

    this._ensureModal();
    this.modal.classList.add('active');
    this._renderPicker();
  }

  close() {
    if (this.modal) this.modal.classList.remove('active');
    this.state = { file: null, scanning: false, result: null };
  }

  _ensureModal() {
    if (this.modal) return;

    const modal = document.createElement('div');
    modal.id = MODAL_ID;
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal" style="max-width: 720px;">
        <div class="modal-header">
          <h3 class="modal-title" id="ocr-modal-title">Scan Receipt</h3>
          <button class="modal-close" id="ocr-modal-close" aria-label="Close">&times;</button>
        </div>
        <div class="modal-body" id="ocr-modal-body"></div>
        <div class="modal-footer" id="ocr-modal-footer"></div>
      </div>
    `;
    document.body.appendChild(modal);

    modal.querySelector('#ocr-modal-close').addEventListener('click', () => this.close());
    modal.addEventListener('click', (event) => {
      // Only a click on the backdrop itself closes; a stray click inside the
      // review form must not discard a scan the user is still editing.
      if (event.target === modal && !this.state.scanning) this.close();
    });

    this.modal = modal;
  }

  _body() { return this.modal.querySelector('#ocr-modal-body'); }
  _footer() { return this.modal.querySelector('#ocr-modal-footer'); }
  _title(text) { this.modal.querySelector('#ocr-modal-title').textContent = text; }

  // ==================== STEP 1: PICK A FILE ====================

  _renderPicker() {
    this._title(this.mode === 'statement' ? 'Import Bank Statement' : 'Scan Receipt');

    if (!ocrService.isConfigured()) {
      this._renderNotConfigured();
      return;
    }

    const bankOptions = CONFIG.API.OCR.BANKS
      .map(bank => `<option value="${escapeHtml(bank.value)}">${escapeHtml(bank.label)}</option>`)
      .join('');

    this._body().innerHTML = `
      <div class="form-group">
        <label class="form-label" for="ocr-file-input">
          ${this.mode === 'statement' ? 'Statement file (image or PDF)' : 'Receipt photo or PDF'}
        </label>
        <input
          type="file"
          id="ocr-file-input"
          class="form-input"
          accept="image/*,application/pdf"
          ${this.mode === 'receipt' ? 'capture="environment"' : ''}
        >
        <p class="text-sm text-gray-500 mt-2">
          Up to ${CONFIG.API.OCR.MAX_UPLOAD_MB} MB.
          ${this.mode === 'statement' ? 'Multi-page PDFs are supported and may take a minute.' : 'On a phone this opens the camera.'}
        </p>
      </div>

      ${this.mode === 'statement' ? `
        <div class="form-group">
          <label class="form-label" for="ocr-bank-select">Bank</label>
          <select id="ocr-bank-select" class="form-select">${bankOptions}</select>
        </div>
      ` : ''}

      <div id="ocr-status"></div>
    `;

    this._footer().innerHTML = `
      <button type="button" class="btn btn-outline" id="ocr-cancel">Cancel</button>
      <button type="button" class="btn btn-primary" id="ocr-scan" disabled>
        <i class="fas fa-magnifying-glass mr-2"></i>Scan
      </button>
    `;

    const fileInput = this._body().querySelector('#ocr-file-input');
    const scanButton = this._footer().querySelector('#ocr-scan');

    fileInput.addEventListener('change', () => {
      this.state.file = fileInput.files && fileInput.files[0] ? fileInput.files[0] : null;
      scanButton.disabled = !this.state.file;
    });

    this._footer().querySelector('#ocr-cancel').addEventListener('click', () => this.close());
    scanButton.addEventListener('click', () => this._scan());
  }

  _renderNotConfigured() {
    this._body().innerHTML = `
      <div class="alert alert-warning">
        <i class="fas fa-triangle-exclamation mr-2"></i>
        The OCR service is not connected yet.
      </div>
      <p class="text-gray-600 mt-4">
        Add the address of your self-hosted OCR service and its API key in
        <strong>Settings</strong>, then come back here.
      </p>
    `;
    this._footer().innerHTML = `
      <button type="button" class="btn btn-outline" id="ocr-cancel">Close</button>
      <button type="button" class="btn btn-primary" id="ocr-go-settings">
        <i class="fas fa-cog mr-2"></i>Open Settings
      </button>
    `;
    this._footer().querySelector('#ocr-cancel').addEventListener('click', () => this.close());
    this._footer().querySelector('#ocr-go-settings').addEventListener('click', () => {
      this.close();
      document.querySelector('.nav-link[data-page="settings"]')?.click();
    });
  }

  // ==================== STEP 2: SCAN ====================

  async _scan() {
    const bankSelect = this._body().querySelector('#ocr-bank-select');
    const bank = bankSelect ? bankSelect.value : '';

    this.state.scanning = true;
    this._renderScanning();

    try {
      if (this.mode === 'statement') {
        const response = await ocrService.scanStatement(this.state.file, { bank });
        this.state.result = response.statement;
        await this._renderStatementReview(response);
      } else {
        const response = await ocrService.scanReceipt(this.state.file);
        this.state.result = response.receipt;
        this._renderReceiptReview(response);
      }
    } catch (error) {
      this._renderError(error);
    } finally {
      this.state.scanning = false;
    }
  }

  _renderScanning() {
    this._body().innerHTML = `
      <div class="text-center py-10">
        <div class="w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
        <p class="text-gray-700 font-medium">Reading the document…</p>
        <p class="text-sm text-gray-500 mt-1">
          First scan after a restart is slower while the models load.
        </p>
      </div>
    `;
    this._footer().innerHTML = '';
  }

  _renderError(error) {
    const message = error instanceof OcrError ? error.message : 'Something went wrong while scanning.';
    this._body().innerHTML = `
      <div class="alert alert-error">
        <i class="fas fa-circle-exclamation mr-2"></i>${escapeHtml(message)}
      </div>
    `;
    this._footer().innerHTML = `
      <button type="button" class="btn btn-outline" id="ocr-cancel">Close</button>
      <button type="button" class="btn btn-primary" id="ocr-retry">Try Again</button>
    `;
    this._footer().querySelector('#ocr-cancel').addEventListener('click', () => this.close());
    this._footer().querySelector('#ocr-retry').addEventListener('click', () => this._renderPicker());
    console.error('OCR scan failed:', error);
  }

  // ==================== STEP 3a: RECEIPT REVIEW ====================

  _renderReceiptReview(response) {
    const receipt = response.receipt;
    const draft = ocrService.receiptToTransaction(receipt);
    const meta = draft._meta;

    const categoryOptions = CONFIG.CATEGORIES.EXPENSE
      .map(category => `<option value="${escapeHtml(category)}"${category === draft.category ? ' selected' : ''}>${escapeHtml(category)}</option>`)
      .join('');

    const warnings = (meta.warnings || []).map(w => `<li>${escapeHtml(w)}</li>`).join('');
    const lineItems = (meta.lineItems || []).slice(0, 12).map(item => `
      <tr>
        <td>${escapeHtml(item.description)}</td>
        <td class="text-right">${formatPeso(item.amount)}</td>
      </tr>
    `).join('');

    this._title('Review Scanned Receipt');
    this._body().innerHTML = `
      ${meta.needsReview ? `
        <div class="alert alert-warning mb-4">
          <i class="fas fa-triangle-exclamation mr-2"></i>
          Some fields are uncertain — check them before saving.
          ${warnings ? `<ul class="list-disc ml-6 mt-2 text-sm">${warnings}</ul>` : ''}
        </div>
      ` : `
        <div class="alert alert-success mb-4">
          <i class="fas fa-circle-check mr-2"></i>
          Read cleanly. Confirm the details and save.
        </div>
      `}

      <form id="ocr-receipt-form">
        <div class="form-group">
          <label class="form-label">Amount * ${this._confidenceBadge(meta.confidence.total)}</label>
          <input type="number" name="amount" class="form-input" step="0.01" min="0"
                 value="${draft.amount !== null && draft.amount !== undefined ? escapeHtml(draft.amount) : ''}" required>
        </div>

        <div class="form-group">
          <label class="form-label">Date * ${this._confidenceBadge(meta.confidence.date)}</label>
          <input type="date" name="date" class="form-input" value="${escapeHtml(draft.date)}" required>
        </div>

        <div class="form-group">
          <label class="form-label">Category *</label>
          <select name="category" class="form-select" required>${categoryOptions}</select>
        </div>

        <div class="form-group">
          <label class="form-label">Payee ${this._confidenceBadge(meta.confidence.merchant)}</label>
          <input type="text" name="payee" class="form-input" value="${escapeHtml(draft.payee)}">
        </div>

        <div class="form-group">
          <label class="form-label">Account</label>
          <input type="text" name="account" class="form-input" value="${escapeHtml(draft.account)}">
        </div>

        <div class="form-group">
          <label class="form-label">Description</label>
          <input type="text" name="description" class="form-input" value="${escapeHtml(draft.description)}">
        </div>
      </form>

      ${lineItems ? `
        <details class="mt-2">
          <summary class="cursor-pointer text-sm text-gray-600">
            ${meta.lineItems.length} line item${meta.lineItems.length === 1 ? '' : 's'} read from the receipt
          </summary>
          <table class="table mt-2"><tbody>${lineItems}</tbody></table>
        </details>
      ` : ''}

      <p class="text-xs text-gray-500 mt-4">
        Read in ${response.meta.duration_ms} ms · ${response.meta.blocks} text blocks ·
        average confidence ${(response.meta.mean_confidence * 100).toFixed(0)}%
      </p>
    `;

    this._footer().innerHTML = `
      <button type="button" class="btn btn-outline" id="ocr-rescan">Scan Another</button>
      <button type="button" class="btn btn-primary" id="ocr-save">
        <i class="fas fa-save mr-2"></i>Save Transaction
      </button>
    `;
    this._footer().querySelector('#ocr-rescan').addEventListener('click', () => this._renderPicker());
    this._footer().querySelector('#ocr-save').addEventListener('click', () => this._saveReceipt(meta));
  }

  _confidenceBadge(confidence) {
    if (confidence === null || confidence === undefined) return '';
    if (confidence >= CONFIG.API.OCR.REVIEW_CONFIDENCE_THRESHOLD) return '';
    return `<span class="badge badge-warning ml-2">low confidence</span>`;
  }

  async _saveReceipt(meta) {
    const form = this._body().querySelector('#ocr-receipt-form');
    if (!form.reportValidity()) return;

    const payload = Object.fromEntries(new FormData(form).entries());

    try {
      await transactionService.createTransaction({
        ...payload,
        type: 'expense',
        tags: ['ocr'],
        aiCategorized: true,
        receiptUrl: meta.invoiceNumber ? `ref:${meta.invoiceNumber}` : ''
      });
      this.close();
      if (this.onSaved) await this.onSaved({ saved: 1 });
    } catch (error) {
      console.error('Failed to save scanned receipt:', error);
      this._renderError(new OcrError('The transaction could not be saved. Check the values and try again.'));
    }
  }

  // ==================== STEP 3b: STATEMENT REVIEW ====================

  async _renderStatementReview(response) {
    const statement = response.statement;
    const { transactions, skipped, summary } = ocrService.statementToTransactions(statement);

    // Compare against what is already stored so a re-imported statement does
    // not silently double every row.
    let unique = transactions;
    let duplicates = [];
    try {
      const existing = await transactionService.getAllTransactions();
      ({ unique, duplicates } = ocrService.filterDuplicates(transactions, existing));
    } catch (error) {
      console.warn('Duplicate check skipped:', error);
    }

    this.state.pending = unique;

    if (unique.length === 0) {
      this._body().innerHTML = `
        <div class="alert alert-warning">
          <i class="fas fa-triangle-exclamation mr-2"></i>
          No new transactions to import.
          ${duplicates.length ? `${duplicates.length} row${duplicates.length === 1 ? '' : 's'} already exist.` : ''}
          ${skipped.length ? `${skipped.length} row${skipped.length === 1 ? '' : 's'} could not be read.` : ''}
        </div>
      `;
      this._footer().innerHTML = `
        <button type="button" class="btn btn-outline" id="ocr-cancel">Close</button>
        <button type="button" class="btn btn-primary" id="ocr-rescan">Scan Another</button>
      `;
      this._footer().querySelector('#ocr-cancel').addEventListener('click', () => this.close());
      this._footer().querySelector('#ocr-rescan').addEventListener('click', () => this._renderPicker());
      return;
    }

    const rows = unique.map((transaction, index) => `
      <tr>
        <td><input type="checkbox" class="ocr-row-check" data-index="${index}" checked></td>
        <td class="whitespace-nowrap">${escapeHtml(transaction.date)}</td>
        <td>
          ${escapeHtml(transaction.description)}
          ${transaction._meta.needsReview ? '<span class="badge badge-warning ml-1">check</span>' : ''}
        </td>
        <td>
          <select class="form-select ocr-row-type" data-index="${index}" style="padding: 0.25rem 0.5rem;">
            <option value="expense"${transaction.type === 'expense' ? ' selected' : ''}>Expense</option>
            <option value="income"${transaction.type === 'income' ? ' selected' : ''}>Income</option>
          </select>
        </td>
        <td class="text-right whitespace-nowrap ${transaction.type === 'income' ? 'text-green-600' : 'text-red-600'}">
          ${formatPeso(transaction.amount)}
        </td>
      </tr>
    `).join('');

    this._title('Review Statement Import');
    this._body().innerHTML = `
      <div class="alert alert-info mb-4">
        <i class="fas fa-circle-info mr-2"></i>
        ${escapeHtml(summary.bank || 'Unknown bank')} ·
        ${summary.periodStart ? `${escapeHtml(summary.periodStart)} to ${escapeHtml(summary.periodEnd)}` : 'period not detected'} ·
        ${unique.length} new row${unique.length === 1 ? '' : 's'}
        ${duplicates.length ? ` · ${duplicates.length} duplicate${duplicates.length === 1 ? '' : 's'} hidden` : ''}
        ${skipped.length ? ` · ${skipped.length} unreadable` : ''}
      </div>

      <p class="text-sm text-gray-600 mb-3">
        Direction is guessed from the wording of each row. Correct anything wrong before importing.
      </p>

      <div style="max-height: 340px; overflow-y: auto;">
        <table class="table">
          <thead>
            <tr>
              <th><input type="checkbox" id="ocr-check-all" checked></th>
              <th>Date</th>
              <th>Description</th>
              <th>Type</th>
              <th class="text-right">Amount</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>

      <p class="text-xs text-gray-500 mt-4">
        Read ${response.meta.pages} page${response.meta.pages === 1 ? '' : 's'} in ${response.meta.duration_ms} ms ·
        average confidence ${(response.meta.mean_confidence * 100).toFixed(0)}%
      </p>
    `;

    this._footer().innerHTML = `
      <button type="button" class="btn btn-outline" id="ocr-rescan">Scan Another</button>
      <button type="button" class="btn btn-primary" id="ocr-import">
        <i class="fas fa-file-import mr-2"></i>Import Selected
      </button>
    `;

    const checkAll = this._body().querySelector('#ocr-check-all');
    checkAll.addEventListener('change', () => {
      this._body().querySelectorAll('.ocr-row-check').forEach(box => { box.checked = checkAll.checked; });
    });

    this._body().querySelectorAll('.ocr-row-type').forEach(select => {
      select.addEventListener('change', (event) => {
        const index = Number(event.target.dataset.index);
        const type = event.target.value;
        const row = this.state.pending[index];
        row.type = type;
        // Keep the category consistent with the corrected direction.
        const fallback = type === 'income' ? 'Other Income' : 'Other Expenses';
        row.category = ocrService.suggestCategory(row.description, type) || fallback;
      });
    });

    this._footer().querySelector('#ocr-rescan').addEventListener('click', () => this._renderPicker());
    this._footer().querySelector('#ocr-import').addEventListener('click', () => this._importStatement());
  }

  async _importStatement() {
    const selected = Array.from(this._body().querySelectorAll('.ocr-row-check'))
      .filter(box => box.checked)
      .map(box => this.state.pending[Number(box.dataset.index)]);

    if (selected.length === 0) return;

    const importButton = this._footer().querySelector('#ocr-import');
    importButton.disabled = true;
    importButton.innerHTML = '<i class="fas fa-spinner fa-spin mr-2"></i>Importing…';

    let saved = 0;
    const failed = [];
    for (const transaction of selected) {
      const { _meta, ...payload } = transaction;
      try {
        await transactionService.createTransaction(payload);
        saved += 1;
      } catch (error) {
        console.error('Failed to import row:', payload, error);
        failed.push(payload);
      }
    }

    this.close();
    if (this.onSaved) await this.onSaved({ saved, failed: failed.length });
  }
}

const receiptScanner = new ReceiptScanner();
export default receiptScanner;
