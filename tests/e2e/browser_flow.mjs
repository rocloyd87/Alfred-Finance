// End-to-end test of the OCR flow in a real browser.
//
// Drives the PWA against tests/e2e/stub_server.py - the real API with only the
// model stubbed - so this exercises the actual client, routes, auth, CORS and
// parsers. See tests/e2e/README.md for how to run it.

import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.join(HERE, 'fixtures');
const APP_URL = process.env.APP_URL || 'http://localhost:8000/index.html';
const OCR_URL = process.env.OCR_URL || 'http://127.0.0.1:8080';
const API_KEY = process.env.OCR_KEY || 'browser-test-key';
// Set STUB_CDN=1 on a machine without access to the CDNs the page uses. DEXIE_PATH
// must then point at a local copy of dexie.min.js (npm pack dexie@3.2.4).
const STUB_CDN = process.env.STUB_CDN === '1';
const DEXIE_PATH = process.env.DEXIE_PATH || '';
// StorageService prefixes every key with 'alfred_', on top of the key name
// 'alfred_api_keys' from config.js.
const API_KEYS_STORAGE_KEY = 'alfred_alfred_api_keys';

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' :: ' + detail : ''}`);
}

const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}
);
const page = await browser.newPage();

const consoleErrors = [];
page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', e => consoleErrors.push('pageerror: ' + e.message));
const notFound = [];
page.on('response', r => { if (r.status() === 404) notFound.push(r.url()); });

if (STUB_CDN) {
  if (!DEXIE_PATH) throw new Error('STUB_CDN=1 requires DEXIE_PATH');
  const dexie = fs.readFileSync(DEXIE_PATH, 'utf8');
  // Dexie is load-bearing; the rest are cosmetic and can be blanked.
  await page.route('**://unpkg.com/dexie**', r => r.fulfill({ contentType: 'application/javascript', body: dexie }));
  await page.route('**://cdn.tailwindcss.com**', r => r.fulfill({ contentType: 'application/javascript', body: '' }));
  await page.route('**://cdn.jsdelivr.net/npm/daisyui**', r => r.fulfill({ contentType: 'text/css', body: '' }));
  await page.route('**://cdnjs.cloudflare.com/**', r => r.fulfill({ contentType: 'text/css', body: '' }));
  await page.route('**://cdn.jsdelivr.net/npm/chart.js**', r => r.fulfill({
    contentType: 'application/javascript',
    body: 'window.Chart = class { constructor(){} destroy(){} update(){} };',
  }));
}

await page.goto(APP_URL);

async function setStoredKey(key) {
  await page.evaluate(([storageKey, value]) => {
    const keys = JSON.parse(localStorage.getItem(storageKey) || '{}');
    keys.ocr = value;
    localStorage.setItem(storageKey, JSON.stringify(keys));
  }, [API_KEYS_STORAGE_KEY, key]);
}

await page.waitForSelector('#app:not(.hidden)', { timeout: 15000 });
check('App boots past the loading screen', true);

// --- Scanner refuses to run unconfigured -------------------------------
await page.click('#scan-receipt-btn');
await page.waitForSelector('#ocr-scanner-modal.active');
const notConfigured = await page.textContent('#ocr-modal-body');
check('Unconfigured scan explains itself instead of failing',
  notConfigured.includes('not connected yet'));

await page.click('#ocr-go-settings');
await page.waitForSelector('#ocr-base-url');
check('"Open Settings" navigates to the settings page', true);

// --- Configure against the live API ------------------------------------
await page.fill('#ocr-base-url', OCR_URL);
await page.fill('#ocr-api-key', API_KEY);
await page.click('#ocr-save-settings');
await page.click('#ocr-test-connection');
await page.waitForFunction(
  () => {
    const el = document.querySelector('#ocr-settings-status');
    return el && !el.textContent.includes('Use Test Connection');
  },
  { timeout: 15000 }
);
const health = await page.textContent('#ocr-settings-status');
check('Test Connection reports a ready engine', health.includes('Engine ready'), health.trim().slice(0, 90));

const keyBoxCleared = await page.inputValue('#ocr-api-key');
check('API key box is cleared after saving', keyBoxCleared === '');

// --- Wrong key must be rejected visibly --------------------------------
await setStoredKey('wrong-key');
const png = fs.readFileSync(path.join(FIXTURES, 'receipt.png'));
await page.click('#scan-receipt-btn');
await page.waitForSelector('#ocr-file-input');
await page.setInputFiles('#ocr-file-input', { name: 'receipt.png', mimeType: 'image/png', buffer: png });
await page.click('#ocr-scan');
await page.waitForSelector('#ocr-modal-body .alert-error', { timeout: 20000 });
const authError = await page.textContent('#ocr-modal-body .alert-error');
check('Invalid API key surfaces the service message', /Invalid API key/i.test(authError), authError.trim());

// --- Restore the good key and scan a receipt ---------------------------
await setStoredKey(API_KEY);
await page.click('#ocr-retry');
await page.waitForSelector('#ocr-file-input');
await page.setInputFiles('#ocr-file-input', { name: 'receipt.png', mimeType: 'image/png', buffer: png });
await page.click('#ocr-scan');
await page.waitForSelector('#ocr-receipt-form', { timeout: 30000 });

const amount = await page.inputValue('#ocr-receipt-form input[name="amount"]');
const date = await page.inputValue('#ocr-receipt-form input[name="date"]');
const payee = await page.inputValue('#ocr-receipt-form input[name="payee"]');
const category = await page.inputValue('#ocr-receipt-form select[name="category"]');
check('Receipt total prefilled (not the cash tendered)', amount === '570.5' || amount === '570.50', amount);
check('Receipt date prefilled', date === '2026-08-14', date);
check('Merchant prefilled as payee', payee === 'SM SUPERMARKET', payee);
check('Category auto-suggested from merchant', category === 'Shopping', category);

const lineItemsText = await page.textContent('#ocr-modal-body');
check('Line items shown for review', lineItemsText.includes('line item'));

await page.click('#ocr-save');
await page.waitForSelector('#ocr-scanner-modal:not(.active)', { timeout: 10000 });

const stored = await page.evaluate(async () => {
  const db = new Dexie('AlfredFinanceDB');
  db.version(1).stores({ transactions: '++id, date, type, category' });
  await db.open();
  return db.table('transactions').toArray();
});
check('Receipt saved exactly one transaction', stored.length === 1, `count=${stored.length}`);
check('Saved amount is correct', stored[0] && Number(stored[0].amount) === 570.5, String(stored[0]?.amount));
check('Saved as an expense', stored[0]?.type === 'expense', stored[0]?.type);
check('Tagged as OCR-sourced', Array.isArray(stored[0]?.tags) && stored[0].tags.includes('ocr'), JSON.stringify(stored[0]?.tags));

// --- Statement import ---------------------------------------------------
// The nav is `hidden md:flex`; Tailwind is stubbed out in this sandbox, so
// the link never becomes visible. Trigger its handler directly.
await page.evaluate(() => document.querySelector('.nav-link[data-page="dashboard"]').click());
await page.waitForSelector('#quick-import-statement', { timeout: 10000 });
check('Dashboard exposes the statement import action', true);
await page.click('#quick-import-statement');
await page.waitForSelector('#ocr-file-input', { timeout: 10000 });
const wide = fs.readFileSync(path.join(FIXTURES, 'statement.png'));
await page.setInputFiles('#ocr-file-input', { name: 'statement.png', mimeType: 'image/png', buffer: wide });
await page.selectOption('#ocr-bank-select', 'BPI');
await page.click('#ocr-scan');
await page.waitForSelector('.ocr-row-check', { timeout: 30000 });

const rowCount = await page.locator('.ocr-row-check').count();
check('Statement rows listed for review', rowCount === 3, `rows=${rowCount}`);

const summary = await page.textContent('.alert-info');
check('Statement summary names the bank', summary.includes('Bank of the Philippine Islands'), summary.trim().slice(0, 80));

const types = await page.locator('.ocr-row-type').evaluateAll(els => els.map(e => e.value));
check('Salary row classified as income', types[0] === 'income', JSON.stringify(types));
check('Withdrawal/bills rows classified as expense', types[1] === 'expense' && types[2] === 'expense', JSON.stringify(types));

// Deselect the middle row to prove selection is honoured.
await page.locator('.ocr-row-check').nth(1).uncheck();
await page.click('#ocr-import');
await page.waitForSelector('#ocr-scanner-modal:not(.active)', { timeout: 15000 });

const afterImport = await page.evaluate(async () => {
  const db = new Dexie('AlfredFinanceDB');
  db.version(1).stores({ transactions: '++id, date, type, category' });
  await db.open();
  return db.table('transactions').toArray();
});
check('Only selected statement rows imported', afterImport.length === 3, `total=${afterImport.length}`);
check('Salary imported as income', afterImport.some(t => t.type === 'income' && Number(t.amount) === 85000), '');

// --- Duplicate guard ----------------------------------------------------
await page.click('#quick-import-statement');
await page.waitForSelector('#ocr-file-input', { timeout: 10000 });
await page.setInputFiles('#ocr-file-input', { name: 'statement.png', mimeType: 'image/png', buffer: wide });
await page.click('#ocr-scan');
await page.waitForSelector('#ocr-modal-body .alert, .ocr-row-check', { timeout: 30000 });
const secondPass = await page.textContent('#ocr-modal-body');
const remaining = await page.locator('.ocr-row-check').count();
check('Re-importing the same statement hides already-saved rows',
  remaining === 1 || secondPass.includes('duplicate'), `remaining=${remaining}`);

await page.keyboard.press('Escape');

// Expected noise: the deliberate wrong-key step (403 + its logged OcrError),
// and the PWA icons the repo does not ship yet.
// The console message for a failed request does not carry the URL, so 404s
// are judged from the response log instead.
const unexpected404s = notFound.filter(url => !/assets\/icons\//.test(url));
const unexpected = consoleErrors.filter(text =>
  !/Invalid API key/i.test(text) &&
  !/403 \(Forbidden\)/.test(text) &&
  !(/404 \(File not found\)/.test(text) && unexpected404s.length === 0)
);
check('No unexpected console errors during the flow', unexpected.length === 0,
  unexpected.slice(0, 3).join(' | '));
check('No unexpected 404s (PWA icons are known-missing)', unexpected404s.length === 0,
  unexpected404s.join(' | '));

if (process.env.SCREENSHOT) await page.screenshot({ path: process.env.SCREENSHOT, fullPage: true });
await browser.close();

const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} browser checks passed`);
process.exit(failed.length ? 1 : 0);
