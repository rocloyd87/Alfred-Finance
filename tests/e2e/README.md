# Browser end-to-end test

Drives the real PWA through the whole OCR flow: configure the service, reject a
bad key, scan a receipt, review and save it, import a statement, and re-import
it to prove the duplicate guard holds.

It runs against `stub_server.py` — the **real** FastAPI app with only the model
call stubbed. Routes, authentication, CORS, response schemas and the parsers are
all genuine, so this catches client/server contract breaks. It does not measure
OCR accuracy; use `services/ocr/scripts/smoke_test.sh` against a deployed
instance for that.

## Running it

Three terminals, or background the first two:

```bash
# 1. the API with a stubbed model
python tests/e2e/stub_server.py

# 2. the PWA
python -m http.server 8000

# 3. the test
cd tests/e2e
npm install
npx playwright install chromium   # first time only
npm test
```

Expected: `25/25 browser checks passed`.

## Options

| Variable | Purpose |
|---|---|
| `APP_URL` | Where the PWA is served (default `http://localhost:8000/index.html`) |
| `OCR_URL` | Where the API is served (default `http://127.0.0.1:8080`) |
| `OCR_KEY` | API key, must match the stub server (default `browser-test-key`) |
| `CHROMIUM_PATH` | Use an existing Chromium instead of Playwright's download |
| `SCREENSHOT` | Path to write a full-page screenshot at the end |
| `STUB_CDN=1` | Intercept the CDN assets the page loads — see below |
| `DEXIE_PATH` | Required with `STUB_CDN=1`: local `dexie.min.js` |

`STUB_CDN=1` is for machines that cannot reach unpkg/jsdelivr/cdnjs. Dexie is
load-bearing so a local copy must be supplied (`npm pack dexie@3.2.4`); Tailwind,
DaisyUI, Font Awesome and Chart.js are blanked or stubbed. Note that without
Tailwind the header nav is invisible (`hidden md:flex` never resolves), which is
why the test clicks that one link programmatically.

```bash
npm pack dexie@3.2.4 && tar xzf dexie-3.2.4.tgz
STUB_CDN=1 DEXIE_PATH=$PWD/package/dist/dexie.min.js npm test
```

## Not in CI

This needs a browser download, a running API and a static server. It is a
pre-merge check you run locally, not a gate on every push. The parser and API
suites in `services/ocr/tests/` are what CI runs.

## Fixtures

`fixtures/receipt.png` and `fixtures/statement.png` are only carriers — the stub
returns fixed detections and tells the two apart by image width (the statement
fixture is wider than 700 px). Editing a fixture's *content* changes nothing;
editing the detections in `stub_server.py` is what changes the test.
