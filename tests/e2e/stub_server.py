"""Run the real OCR API with only the model stubbed.

Everything the browser touches is genuine - routes, auth, CORS, response
schemas, and the parsers. The single fake is the inference call, which returns
fixed detections so the flow is deterministic and needs no model weights.

    python tests/e2e/stub_server.py            # serves on 127.0.0.1:8080
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "services" / "ocr"))

os.environ.setdefault("ALFRED_OCR_API_KEYS", "browser-test-key")
os.environ.setdefault("ALFRED_OCR_CORS_ORIGINS", "http://localhost:8000")
os.environ.setdefault("ALFRED_OCR_WARMUP_ON_START", "false")

from app.parsers.layout import TextBlock  # noqa: E402

CHAR_WIDTH = 9.0
ROW_HEIGHT = 22.0


def _blocks(spec: list[tuple[int, float, str]]) -> list[TextBlock]:
    out = []
    for row, col, text in spec:
        left, top = col * CHAR_WIDTH, row * ROW_HEIGHT
        right, bottom = left + len(text) * CHAR_WIDTH, top + 18
        out.append(TextBlock(text, 0.95, [[left, top], [right, top], [right, bottom], [left, bottom]]))
    return out


RECEIPT = _blocks([
    (0, 12, "SM SUPERMARKET"),
    (1, 10, "VAT REG TIN: 123-456-789-0001"),
    (2, 10, "OFFICIAL RECEIPT NO: OR-889231"),
    (3, 10, "Date: 08/14/2026"),
    (5, 2, "Bear Brand Milk 1L"), (5, 40, "289.00"),
    (6, 2, "2 x Lucky Me Pancit Canton"), (6, 40, "36.00"),
    (7, 2, "Bounty Fresh Eggs Tray"), (7, 40, "245.50"),
    (9, 2, "TOTAL AMOUNT DUE"), (9, 40, "570.50"),
    (10, 2, "CASH TENDERED"), (10, 40, "1,000.00"),
])

STATEMENT = _blocks([
    (0, 8, "BANK OF THE PHILIPPINE ISLANDS"),
    (1, 8, "Statement of Account"),
    (3, 2, "08/03/2026"), (3, 20, "SALARY CREDIT ELINK"), (3, 48, "85,000.00"), (3, 62, "110,000.00"),
    (4, 2, "08/05/2026"), (4, 20, "ATM WITHDRAWAL GENSAN"), (4, 48, "5,000.00"), (4, 62, "105,000.00"),
    (5, 2, "08/09/2026"), (5, 20, "BILLS PAY MERALCO"), (5, 48, "3,450.75"), (5, 62, "101,549.25"),
])

# The fixtures differ in width, which is how this stub decides which document
# it was handed - the endpoint itself carries no such hint.
WIDE_PAGE_THRESHOLD = 700


class StubEngine:
    ready = True
    load_error = None

    def __init__(self, *_args, **_kwargs) -> None:
        pass

    def warmup(self) -> None:
        pass

    def shutdown(self) -> None:
        pass

    def recognise(self, page):
        return STATEMENT if page.shape[1] > WIDE_PAGE_THRESHOLD else RECEIPT


from app import main as main_module  # noqa: E402

main_module.OcrEngine = StubEngine

app = main_module.app

if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=int(os.environ.get("PORT", "8080")), log_level="warning")
