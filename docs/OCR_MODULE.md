# OCR Module (PaddleOCR)

Self-hosted OCR for Alfred Finance. PaddleOCR runs on your Hetzner VPS behind
an HTTPS reverse proxy and exposes a small HTTP API that the PWA — and any
other automation you own — can call.

- Service source: [`services/ocr/`](../services/ocr)
- Deployment stack: [`deploy/hetzner/`](../deploy/hetzner)
- PWA client: [`assets/js/integrations/OcrService.js`](../assets/js/integrations/OcrService.js)

---

## Why a service and not Tesseract.js in the browser

The README's original plan was Tesseract.js in the page. That works for clean,
flat, high-contrast text and falls apart on a phone photo of a curled BIR
receipt or a scanned bank statement. PaddleOCR's detection model handles the
skew, the shadow gradient, and the thermal-printer dot matrix that Tesseract
misses — but it needs ~2 GB of RAM and a few hundred MB of weights, which is
exactly what a VPS is for and what a phone browser is not.

The trade: OCR now requires a network round trip and the image leaves the
device. Since this is your own VPS, the data stays under your control, but it
is no longer strictly offline-only. The rest of the app is unchanged.

---

## What the API returns

Three endpoints, increasing in how much interpretation they do.

| Endpoint | Use it for |
|---|---|
| `POST /v1/ocr/text` | Raw text + per-line geometry. Parse it yourself downstream. |
| `POST /v1/ocr/receipt` | Merchant, date, total, VAT, TIN, line items. |
| `POST /v1/ocr/statement` | Bank/e-wallet statement rows with debit/credit direction. |
| `GET /health` | Liveness. Unauthenticated so uptime checks can poll it. |

Interactive docs live at `https://your-ocr-domain/docs` once deployed.

All endpoints accept `multipart/form-data` with a `file` field (image or PDF)
and require an API key as `X-API-Key` (or `Authorization: Bearer`).

### Receipt response shape

```json
{
  "meta": { "pages": 1, "blocks": 34, "duration_ms": 2840, "mean_confidence": 0.94, "engine": "paddleocr:PP-OCRv5:en" },
  "receipt": {
    "merchant": "SM SUPERMARKET",
    "date": "2026-08-14",
    "total": 570.50,
    "subtotal": 570.50,
    "vat": 61.13,
    "currency": "PHP",
    "tin": "123-456-789-0001",
    "invoice_number": "OR-889231",
    "payment_method": null,
    "line_items": [
      { "description": "Bear Brand Milk 1L", "amount": 289.0, "quantity": null, "unit_price": null, "confidence": 0.95 }
    ],
    "field_confidence": { "merchant": 0.95, "date": 0.9, "total": 0.95 },
    "warnings": []
  },
  "text": "SM SUPERMARKET\n..."
}
```

**Read `field_confidence` and `warnings` before trusting a number.** When no
labelled total line is found the parser falls back to the largest amount on the
page, reports confidence `0.4`, and says so in `warnings`. That is a guess, not
a reading.

### Statement response shape

Each row carries `direction` (`debit`/`credit`) and a convenience `type`
(`expense`/`income`). Rows are classified by keyword; an unlabelled row
defaults to `debit`, because statements are dominated by spending. Always
review before bulk-importing.

---

## Deploying to the Hetzner VPS

### 1. Size the server

| Plan | vCPU | RAM | Verdict |
|---|---|---|---|
| CX22 | 2 | 4 GB | Works. Single receipt ~3-6s. Add swap (the installer does). |
| CPX31 | 4 | 8 GB | Comfortable. Multi-page PDFs without thrashing. |
| CX11 / 2 GB | 1-2 | 2 GB | Too small — the build gets OOM-killed. |

CPU-only is assumed throughout. A GPU is not worth it at personal volumes.

### 2. Point a subdomain at it

Create an `A` record for e.g. `ocr.yourdomain.com` → the VPS IPv4 **before**
running the installer. Caddy requests a certificate on first boot and a wrong
DNS record burns Let's Encrypt rate limits.

### 3. Run the installer

```bash
ssh root@your-vps-ip
curl -fsSL https://raw.githubusercontent.com/rocloyd87/alfred-finance/main/deploy/hetzner/install.sh -o install.sh
less install.sh          # read it before running anything as root
sudo bash install.sh
```

The first run installs Docker, adds swap, configures `ufw` (only 22/80/443),
clones the repo to `/opt/alfred`, writes `deploy/hetzner/.env` with a generated
API key, then **stops** and prints the key. Store it in a password manager.

Fill in `OCR_DOMAIN`, `ACME_EMAIL`, and `ALFRED_OCR_CORS_ORIGINS` in
`/opt/alfred/deploy/hetzner/.env`, then run the installer again. The second run
builds and starts the stack (10-20 minutes; the paddlepaddle wheel is large).

On first start the container downloads the PP-OCR detection and recognition
weights from PaddlePaddle's model hosts. The VPS therefore needs outbound HTTPS
on first boot — `ufw` only restricts inbound, so a default Hetzner box is fine,
but a locked-down egress policy must allow it. If the download is blocked the
service starts and `/health` reports `degraded` with
`No available model hosting platforms detected`; requests then return `503`
rather than failing silently. Weights are cached on a Docker volume, so this
happens once.

### 4. Verify

```bash
curl https://ocr.yourdomain.com/health
curl -X POST https://ocr.yourdomain.com/v1/ocr/receipt \
  -H "X-API-Key: YOUR_KEY" \
  -F "file=@receipt.jpg"
```

### 5. Connect the PWA

Open Alfred, go to **Settings → Document Scanning (OCR)**, enter the service URL
and the API key, hit **Save**, then **Test Connection**. A green "Engine ready"
confirms the whole path — DNS, TLS, CORS and the key — before you scan anything.

Both values are stored on the device only. Leaving the key box empty on a later
save keeps the stored key rather than clearing it.

The origin serving the PWA must be listed in `ALFRED_OCR_CORS_ORIGINS` on the
VPS — for GitHub Pages that is `https://rocloyd87.github.io` (origin only, no
path, no trailing slash). A missing origin and a down server look identical
from the browser, which is why `OcrService` says so in its error text.

---

## Using it from the PWA

Two entry points, both of which open a review screen before anything is saved:

- **Scan** in the header, or **Scan Receipt** in the dashboard's Quick Actions —
  one receipt to one transaction. On a phone this opens the camera directly.
- **Import Statement** in Quick Actions — a statement to many transactions, with
  a row-by-row table where you can fix the income/expense direction and untick
  rows before importing. Rows matching transactions you already have are hidden.

Nothing is written to the database without confirmation. Fields the parser is
unsure about are flagged "low confidence" and the banner lists any warnings.

To drive it yourself:

```js
import ocrService from './assets/js/integrations/OcrService.js';
import transactionService from './assets/js/services/TransactionService.js';

// --- Receipt -> one transaction ---
const { receipt } = await ocrService.scanReceipt(file);
const draft = ocrService.receiptToTransaction(receipt);

if (draft._meta.needsReview) {
  // Show the draft for confirmation; do not save silently.
}
const { _meta, ...payload } = draft;
await transactionService.createTransaction(payload);

// --- Statement -> many transactions ---
const { statement } = await ocrService.scanStatement(file, { bank: 'BPI' });
const { transactions, skipped, summary } = ocrService.statementToTransactions(statement);

const existing = await transactionService.getAllTransactions();
const { unique, duplicates } = ocrService.filterDuplicates(transactions, existing);
```

`receiptToTransaction` and `statementToTransactions` attach a `_meta` object
carrying confidence, warnings, and a `dedupeKey`. Strip `_meta` before handing
the payload to `TransactionService` — it is for the review UI, not the database.

Category suggestions come from a Philippine merchant keyword table in
`OcrService.js` (Jollibee → Food & Dining, Meralco → Bills & Utilities, and so
on). Unmatched merchants fall back to `Other Expenses`; extend `CATEGORY_HINTS`
as you notice gaps.

---

## Using it from other automations

The API is plain HTTP with an API key, so anything can call it.

**curl / shell:**

```bash
curl -sX POST https://ocr.yourdomain.com/v1/ocr/statement \
  -H "X-API-Key: $ALFRED_OCR_KEY" \
  -F "file=@bpi-august.pdf" -F "bank=BPI" | jq '.statement.rows'
```

**n8n:** HTTP Request node → POST, Body Content Type `n8n Binary File`, field
name `file`, header `X-API-Key`. Chain it after an IMAP/Gmail trigger to OCR
statement attachments as they arrive.

**Google Apps Script** (for the Alfred sheet):

```javascript
function ocrReceipt(blob) {
  const response = UrlFetchApp.fetch('https://ocr.yourdomain.com/v1/ocr/receipt', {
    method: 'post',
    headers: { 'X-API-Key': PropertiesService.getScriptProperties().getProperty('OCR_KEY') },
    payload: { file: blob },
    muteHttpExceptions: true
  });
  return JSON.parse(response.getContentText()).receipt;
}
```

**Python:**

```python
import requests

with open("receipt.jpg", "rb") as fh:
    r = requests.post(
        "https://ocr.yourdomain.com/v1/ocr/receipt",
        headers={"X-API-Key": KEY},
        files={"file": fh},
        timeout=180,
    )
print(r.json()["receipt"]["total"])
```

---

## Operating it

```bash
cd /opt/alfred/deploy/hetzner

docker compose logs -f ocr        # follow logs
docker compose restart ocr        # restart after an .env change
docker compose up -d --build      # deploy new code
docker stats                      # watch memory during a big PDF
```

Update to the latest code:

```bash
cd /opt/alfred && git pull && cd deploy/hetzner && docker compose up -d --build
```

Model weights live on the `alfred_ocr_models` volume, so rebuilds do not
re-download them.

### Tuning

All knobs are environment variables in `deploy/hetzner/.env`:

| Variable | Default | Notes |
|---|---|---|
| `ALFRED_OCR_CPU_THREADS` | 4 | Match your vCPU count. |
| `ALFRED_OCR_MAX_UPLOAD_MB` | 15 | Also raise `max_size` in the Caddyfile if you increase this. |
| `ALFRED_OCR_MAX_PDF_PAGES` | 20 | Guards against a 200-page PDF pinning the CPU. |
| `ALFRED_OCR_OCR_VERSION` | PP-OCRv5 | `PP-OCRv4` is lighter and slightly less accurate. |
| `ALFRED_OCR_LANG` | en | English covers Filipino receipts; the text is English/Taglish in Latin script. |

The service runs one uvicorn worker on purpose — PaddleOCR holds the model in
process memory and is not thread safe. Requests queue behind a single worker
thread. If you need throughput, run replicas, not workers.

---

## Security notes

- The OCR container publishes no ports; Caddy is the only ingress.
- Every endpoint except `/health` requires an API key, compared in constant time.
- `ufw` allows only 22, 80, 443.
- Rotate a key by editing `ALFRED_OCR_API_KEYS` (comma-separated, so you can
  add the new key, migrate clients, then drop the old one) and restarting.
- `ALFRED_OCR_ALLOW_ANONYMOUS=true` exists for private-network deploys only.
  The service logs a warning and refuses to start with no keys and no explicit
  opt-in.
- Uploaded files are processed in memory and never written to disk.
- Statement parsing keeps only the last 8 characters of any account number it
  sees, so full account numbers are not echoed back in responses.

---

## Known limits

- **Handwriting** is not reliably read. This is a printed-text model.
- **Statement layouts vary.** The row parser assumes `date | description |
  amount [| balance]`. A bank that puts debits and credits in separate columns
  will parse the amount correctly but may misclassify direction — check
  `direction` before importing, and add a profile in
  `services/ocr/app/parsers/patterns.py` if a layout recurs.
- **Two-digit years** are resolved against today's date; pass `reference_date`
  when importing old documents.
- **Dates are read month-first** (Philippine convention). An unambiguous
  day-first date like `25/12/2026` is detected and corrected; `05/06/2026` is
  not ambiguous to the parser and reads as May 6.
- Cold start after a restart is ~30-60s while the models load. `/health`
  reports `degraded` until then.

## Verification status

What is tested, and what still needs your hardware:

- **Unit + API suite — 85 tests** (`cd services/ocr && python -m pytest`, no
  paddlepaddle needed): receipt and statement parsers against synthetic OCR
  output with real coordinates; the PaddleOCR 2.x/3.x result-normalising seam
  against both shapes; image and PDF decoding with page and size limits; every
  route, auth path and error code with the engine stubbed. Run in CI on any
  change under `services/ocr/`, alongside a Docker image build.
- **Browser end-to-end — 25 checks** (`tests/e2e`, see its README): the real PWA
  against the real API with only the model stubbed — configure, reject a bad
  key, scan, review, save, import a statement, and re-import to confirm the
  duplicate guard. Local pre-merge check, not in CI.
- **Not verified anywhere but your VPS: OCR accuracy.** The build environment
  blocks PaddlePaddle's model hosts, so no real inference has run. The
  PaddleOCR 3.7 constructor accepts the arguments in `engine.py` (it failed at
  weight download, not configuration), but how well it reads *your* receipts is
  unmeasured.

Close that last gap right after deploying:

```bash
cd /opt/alfred/services/ocr
./scripts/smoke_test.sh https://ocr.yourdomain.com "$YOUR_API_KEY"
```

It checks `/health`, confirms unauthenticated and wrong-key requests are
rejected, then runs a bundled receipt through the real models and asserts the
parsed merchant, date and total — including that the total is ₱570.50 and not
the ₱1,000.00 cash tendered. Then point it at your own documents:

```bash
./scripts/smoke_test.sh https://ocr.yourdomain.com "$KEY" ~/my-receipt.jpg
```

A wrong total or date there means the parser needs tuning for that layout, not
that OCR failed — the raw text in `/v1/ocr/text` will usually show the reading
was fine.
