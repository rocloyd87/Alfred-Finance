# Alfred OCR Service

Self-hosted PaddleOCR wrapped in FastAPI. Reads Philippine receipts and bank
statements and returns structured JSON.

Deployment, API reference, and integration examples:
[`docs/OCR_MODULE.md`](../../docs/OCR_MODULE.md).

## Layout

```
app/
  main.py          FastAPI routes
  engine.py        PaddleOCR lifecycle, PDF/image decoding, result normalising
  config.py        environment-driven settings
  security.py      API key check
  schemas.py       response models
  parsers/
    layout.py      detections -> reading-ordered lines
    patterns.py    peso amounts, PH dates, bank profiles
    receipt.py     receipt -> merchant/date/total/items
    statement.py   statement -> transaction rows
tests/             parser suite (no PaddleOCR needed)
```

The parsers deliberately import nothing from PaddleOCR. Anything that touches
inference lives in `engine.py`, so the document logic — the part most likely to
need tuning against a real receipt — stays fast to test.

## Local development

```bash
cd services/ocr
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt -r requirements-dev.txt

export ALFRED_OCR_API_KEYS=dev-key
export ALFRED_OCR_CORS_ORIGINS=http://localhost:8000
uvicorn app.main:app --reload --port 8080
```

First start downloads the models (a few hundred MB) and takes a minute.
Open http://localhost:8080/docs to try the endpoints.

## Tests

```bash
cd services/ocr
pip install -r requirements-dev.txt
python -m pytest
```

The suite runs without `paddlepaddle` installed. Tests build synthetic OCR
output (`tests/helpers.py`) with real coordinates, so column-position logic —
"the total is the right-most number on the labelled row", "the right-most of
two money columns is the running balance" — is exercised for real rather than
mocked away.

## Adding a bank profile

When a statement layout parses badly, add an entry to `BANK_PROFILES` in
`app/parsers/patterns.py` and a test case in `tests/test_statement.py` built
from the actual column positions. Detection ranks by earliest mention, not hit
count, so the issuer in the header wins over counterparty banks named in the
rows.
