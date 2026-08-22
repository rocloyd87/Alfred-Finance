"""API-level tests with the inference engine stubbed.

These cover routing, auth, validation and response shape. Model accuracy is
not in scope here - the parser suite covers the document logic.
"""

import io

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app import engine as engine_module
from app.config import get_settings
from app.parsers.layout import TextBlock

API_KEY = "test-key"


def _png_bytes(size=(320, 200)) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", size, "white").save(buffer, format="PNG")
    return buffer.getvalue()


def _blocks():
    """A minimal receipt: merchant line, then a labelled total."""
    def poly(left, top, width, height=18):
        return [[left, top], [left + width, top], [left + width, top + height], [left, top + height]]

    return [
        TextBlock("ALING NENA STORE", 0.97, poly(20, 10, 180, 24)),
        TextBlock("Date: 08/14/2026", 0.95, poly(20, 50, 140)),
        TextBlock("TOTAL AMOUNT DUE", 0.96, poly(20, 90, 150)),
        TextBlock("1,234.56", 0.94, poly(240, 90, 70)),
    ]


class StubEngine:
    """Stands in for OcrEngine without loading any model."""

    ready = True
    load_error = None

    def __init__(self, *_args, **_kwargs):
        pass

    def warmup(self):
        return None

    def shutdown(self):
        return None

    def recognise(self, _image):
        return _blocks()


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("ALFRED_OCR_API_KEYS", API_KEY)
    monkeypatch.setenv("ALFRED_OCR_CORS_ORIGINS", "https://example.test")
    monkeypatch.setenv("ALFRED_OCR_WARMUP_ON_START", "false")
    get_settings.cache_clear()

    from app import main as main_module

    monkeypatch.setattr(main_module, "OcrEngine", StubEngine)
    monkeypatch.setattr(engine_module, "OcrEngine", StubEngine)

    with TestClient(main_module.app) as test_client:
        yield test_client

    get_settings.cache_clear()


class TestHealth:
    def test_health_needs_no_key(self, client):
        response = client.get("/health")
        assert response.status_code == 200
        assert response.json()["status"] == "ok"


class TestAuth:
    def test_missing_key_is_401(self, client):
        response = client.post("/v1/ocr/text", files={"file": ("r.png", _png_bytes(), "image/png")})
        assert response.status_code == 401

    def test_wrong_key_is_403(self, client):
        response = client.post(
            "/v1/ocr/text",
            headers={"X-API-Key": "nope"},
            files={"file": ("r.png", _png_bytes(), "image/png")},
        )
        assert response.status_code == 403

    def test_bearer_token_is_accepted(self, client):
        response = client.post(
            "/v1/ocr/text",
            headers={"Authorization": f"Bearer {API_KEY}"},
            files={"file": ("r.png", _png_bytes(), "image/png")},
        )
        assert response.status_code == 200


class TestTextEndpoint:
    def test_returns_text_and_lines(self, client):
        response = client.post(
            "/v1/ocr/text",
            headers={"X-API-Key": API_KEY},
            files={"file": ("r.png", _png_bytes(), "image/png")},
        )
        assert response.status_code == 200
        body = response.json()
        assert "ALING NENA STORE" in body["text"]
        assert body["meta"]["pages"] == 1
        assert body["meta"]["blocks"] == 4
        # Geometry is opt-in to keep responses small.
        assert body["blocks"] is None

    def test_include_blocks_returns_geometry(self, client):
        response = client.post(
            "/v1/ocr/text",
            headers={"X-API-Key": API_KEY},
            data={"include_blocks": "true"},
            files={"file": ("r.png", _png_bytes(), "image/png")},
        )
        assert len(response.json()["blocks"]) == 4


class TestReceiptEndpoint:
    def test_parses_receipt(self, client):
        response = client.post(
            "/v1/ocr/receipt",
            headers={"X-API-Key": API_KEY},
            files={"file": ("r.png", _png_bytes(), "image/png")},
        )
        assert response.status_code == 200
        receipt = response.json()["receipt"]
        assert receipt["merchant"] == "ALING NENA STORE"
        assert receipt["total"] == 1234.56
        assert receipt["date"] == "2026-08-14"

    def test_bad_reference_date_is_422(self, client):
        response = client.post(
            "/v1/ocr/receipt",
            headers={"X-API-Key": API_KEY},
            data={"reference_date": "14-08-2026"},
            files={"file": ("r.png", _png_bytes(), "image/png")},
        )
        assert response.status_code == 422


class TestStatementEndpoint:
    def test_returns_statement_envelope(self, client):
        response = client.post(
            "/v1/ocr/statement",
            headers={"X-API-Key": API_KEY},
            data={"bank": "BPI"},
            files={"file": ("s.png", _png_bytes(), "image/png")},
        )
        assert response.status_code == 200
        assert response.json()["statement"]["bank"] == "BPI"


class TestInputValidation:
    def test_corrupt_image_is_422(self, client):
        response = client.post(
            "/v1/ocr/text",
            headers={"X-API-Key": API_KEY},
            files={"file": ("r.png", b"not an image", "image/png")},
        )
        assert response.status_code == 422

    def test_empty_file_is_422(self, client):
        response = client.post(
            "/v1/ocr/text",
            headers={"X-API-Key": API_KEY},
            files={"file": ("r.png", b"", "image/png")},
        )
        assert response.status_code == 422

    def test_oversized_file_is_rejected(self, client, monkeypatch):
        monkeypatch.setenv("ALFRED_OCR_MAX_UPLOAD_MB", "1")
        get_settings.cache_clear()
        oversized = _png_bytes((3000, 3000)) + b"\x00" * (2 * 1024 * 1024)
        response = client.post(
            "/v1/ocr/text",
            headers={"X-API-Key": API_KEY},
            files={"file": ("big.png", oversized, "image/png")},
        )
        assert response.status_code == 422
        get_settings.cache_clear()

    def test_cors_preflight_allows_configured_origin(self, client):
        response = client.options(
            "/v1/ocr/receipt",
            headers={
                "Origin": "https://example.test",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "X-API-Key",
            },
        )
        assert response.status_code == 200
        assert response.headers["access-control-allow-origin"] == "https://example.test"
