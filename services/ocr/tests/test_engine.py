"""Engine-level tests: result normalising and input decoding.

`_normalise_result` is the compatibility seam between PaddleOCR 2.x and 3.x
output shapes, so it is tested against both directly rather than through a
live model.
"""

import io

import numpy as np
import pytest
from PIL import Image

from app.config import Settings
from app.engine import DocumentError, _coerce_polygon, _normalise_result, load_pages

BOX = [[10.0, 10.0], [110.0, 10.0], [110.0, 30.0], [10.0, 30.0]]


def _settings(**overrides) -> Settings:
    base = {"api_keys": "k", "max_upload_mb": 1, "max_pdf_pages": 3}
    base.update(overrides)
    return Settings(**base)


class TestNormaliseV3:
    """PaddleOCR 3.x returns dict-like results with parallel arrays."""

    def test_parses_parallel_arrays(self):
        raw = [{
            "rec_texts": ["TOTAL", "570.50"],
            "rec_scores": [0.98, 0.95],
            "rec_polys": [BOX, BOX],
        }]
        blocks = _normalise_result(raw, 0.5)
        assert [b.text for b in blocks] == ["TOTAL", "570.50"]
        assert blocks[0].confidence == pytest.approx(0.98)

    def test_drops_low_confidence(self):
        raw = [{"rec_texts": ["good", "noise"], "rec_scores": [0.9, 0.2], "rec_polys": [BOX, BOX]}]
        assert [b.text for b in _normalise_result(raw, 0.5)] == ["good"]

    def test_falls_back_to_dt_polys(self):
        raw = [{"rec_texts": ["A"], "rec_scores": [0.9], "dt_polys": [BOX]}]
        assert _normalise_result(raw, 0.5)[0].polygon == BOX

    def test_tolerates_missing_polygons(self):
        raw = [{"rec_texts": ["A"], "rec_scores": [0.9]}]
        blocks = _normalise_result(raw, 0.5)
        assert blocks[0].polygon == []

    def test_reads_result_objects_exposing_json(self):
        class OCRResult:
            json = {"res": {"rec_texts": ["A"], "rec_scores": [0.9], "rec_polys": [BOX]}}

        assert _normalise_result([OCRResult()], 0.5)[0].text == "A"

    def test_handles_numpy_polygons(self):
        raw = [{"rec_texts": ["A"], "rec_scores": [0.9], "rec_polys": [np.array(BOX)]}]
        assert _normalise_result(raw, 0.5)[0].polygon == BOX


class TestNormaliseV2:
    """PaddleOCR 2.x returns [[box, (text, score)], ...] per page."""

    def test_parses_legacy_shape(self):
        raw = [[[BOX, ("TOTAL", 0.97)], [BOX, ("570.50", 0.93)]]]
        blocks = _normalise_result(raw, 0.5)
        assert [b.text for b in blocks] == ["TOTAL", "570.50"]

    def test_drops_low_confidence(self):
        raw = [[[BOX, ("good", 0.9)], [BOX, ("noise", 0.1)]]]
        assert [b.text for b in _normalise_result(raw, 0.5)] == ["good"]

    def test_skips_malformed_entries(self):
        raw = [[[BOX, ("ok", 0.9)], "garbage", [BOX]]]
        assert [b.text for b in _normalise_result(raw, 0.5)] == ["ok"]


class TestNormaliseEdges:
    def test_none_result(self):
        assert _normalise_result(None, 0.5) == []

    def test_page_of_none(self):
        assert _normalise_result([None], 0.5) == []

    def test_blank_text_dropped(self):
        raw = [{"rec_texts": ["  ", "A"], "rec_scores": [0.9, 0.9], "rec_polys": [BOX, BOX]}]
        assert [b.text for b in _normalise_result(raw, 0.5)] == ["A"]

    def test_coerce_polygon_rejects_garbage(self):
        assert _coerce_polygon("not a polygon") == []


def _png(size=(60, 40), fmt="PNG") -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", size, "white").save(buffer, format=fmt)
    return buffer.getvalue()


class TestLoadPages:
    def test_single_image(self):
        pages = load_pages(_png(), "image/png", _settings())
        assert len(pages) == 1
        assert pages[0].shape[2] == 3  # RGB

    def test_jpeg(self):
        pages = load_pages(_png(fmt="JPEG"), "image/jpeg", _settings())
        assert len(pages) == 1

    def test_empty_upload_rejected(self):
        with pytest.raises(DocumentError, match="empty"):
            load_pages(b"", "image/png", _settings())

    def test_oversize_rejected(self):
        with pytest.raises(DocumentError, match="exceeds"):
            load_pages(b"x" * (2 * 1024 * 1024), "image/png", _settings())

    def test_corrupt_image_rejected(self):
        with pytest.raises(DocumentError, match="decode"):
            load_pages(b"definitely not an image", "image/png", _settings())

    def test_pdf_detected_by_magic_bytes_not_just_mime(self):
        pdf = _make_pdf(2)
        # Browsers sometimes send application/octet-stream for a PDF.
        pages = load_pages(pdf, "application/octet-stream", _settings())
        assert len(pages) == 2

    def test_pdf_page_limit_enforced(self):
        pdf = _make_pdf(5)
        with pytest.raises(DocumentError, match="at most"):
            load_pages(pdf, "application/pdf", _settings())


def _make_pdf(page_count: int) -> bytes:
    images = [Image.new("RGB", (200, 280), "white") for _ in range(page_count)]
    buffer = io.BytesIO()
    images[0].save(buffer, format="PDF", save_all=True, append_images=images[1:])
    return buffer.getvalue()
