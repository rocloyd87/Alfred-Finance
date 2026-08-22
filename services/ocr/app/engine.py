"""PaddleOCR engine wrapper.

Two things this file exists to handle:

1. PaddleOCR loads several hundred MB of weights and is *not* thread safe, so
   the pipeline is built once and every inference is serialised onto a single
   dedicated worker thread.
2. PaddleOCR 3.x replaced the 2.x `ocr(img, cls=True)` call with `predict()`
   and a different result shape. We normalise both into `TextBlock`s so the
   parsers never see a version difference.
"""

from __future__ import annotations

import io
import logging
import threading
import time
from concurrent.futures import Future, ThreadPoolExecutor
from typing import Any

import numpy as np
from PIL import Image, ImageOps

from .config import Settings
from .parsers.layout import TextBlock

logger = logging.getLogger("alfred.ocr.engine")

# Formats we accept directly as images; anything else must be a PDF.
IMAGE_CONTENT_TYPES = {
    "image/jpeg", "image/jpg", "image/png", "image/webp",
    "image/bmp", "image/tiff", "image/heic", "image/heif",
}
PDF_CONTENT_TYPES = {"application/pdf"}


class OcrUnavailableError(RuntimeError):
    """Raised when the inference pipeline could not be constructed."""


class DocumentError(ValueError):
    """Raised for input the caller can fix (bad file, too many pages)."""


class OcrEngine:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._pipeline: Any = None
        self._lock = threading.Lock()
        # maxsize 1: PaddleOCR is single-threaded, extra workers only thrash.
        self._executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="paddleocr")
        self._ready = False
        self._load_error: str | None = None
        self._loaded_at: float | None = None

    # --- lifecycle --------------------------------------------------------

    @property
    def ready(self) -> bool:
        return self._ready

    @property
    def load_error(self) -> str | None:
        return self._load_error

    def _build_pipeline(self) -> Any:
        from paddleocr import PaddleOCR  # imported lazily: ~10s and heavy

        kwargs: dict[str, Any] = {
            "lang": self._settings.lang,
            "device": self._settings.device,
            "use_doc_orientation_classify": self._settings.use_doc_orientation_classify,
            "use_doc_unwarping": self._settings.use_doc_unwarping,
            "use_textline_orientation": self._settings.use_textline_orientation,
        }
        if self._settings.ocr_version:
            kwargs["ocr_version"] = self._settings.ocr_version

        try:
            return PaddleOCR(**kwargs)
        except TypeError:
            # PaddleOCR 2.x does not know the 3.x keyword arguments.
            logger.warning("Falling back to the PaddleOCR 2.x constructor signature")
            return PaddleOCR(lang=self._settings.lang, use_angle_cls=True, show_log=False)

    def load(self) -> None:
        """Build the pipeline. Safe to call more than once."""
        with self._lock:
            if self._ready:
                return
            started = time.perf_counter()
            try:
                self._pipeline = self._build_pipeline()
            except Exception as exc:  # noqa: BLE001 - surfaced through /health
                self._load_error = f"{type(exc).__name__}: {exc}"
                logger.exception("Failed to initialise PaddleOCR")
                raise OcrUnavailableError(self._load_error) from exc
            self._ready = True
            self._loaded_at = time.time()
            logger.info("PaddleOCR ready in %.1fs", time.perf_counter() - started)

    def warmup(self) -> None:
        """Run one tiny inference so the first real request is not the slow one."""
        try:
            self.load()
            blank = np.full((64, 256, 3), 255, dtype=np.uint8)
            self._run_sync(blank)
            logger.info("PaddleOCR warmup complete")
        except Exception:  # noqa: BLE001 - warmup must never kill startup
            logger.exception("PaddleOCR warmup failed; the service will retry on first request")

    def shutdown(self) -> None:
        self._executor.shutdown(wait=False, cancel_futures=True)

    # --- inference --------------------------------------------------------

    def _run_sync(self, image: np.ndarray) -> list[TextBlock]:
        if self._pipeline is None:
            self.load()
        pipeline = self._pipeline
        if hasattr(pipeline, "predict"):
            raw = pipeline.predict(image)
        else:  # PaddleOCR 2.x
            raw = pipeline.ocr(image, cls=True)
        return _normalise_result(raw, self._settings.text_score_threshold)

    def recognise(self, image: np.ndarray) -> list[TextBlock]:
        """Run OCR on one page, serialised behind the worker thread."""
        future: Future[list[TextBlock]] = self._executor.submit(self._run_sync, image)
        return future.result(timeout=self._settings.request_timeout_seconds)


def _normalise_result(raw: Any, score_threshold: float) -> list[TextBlock]:
    """Flatten either PaddleOCR result shape into TextBlocks."""
    blocks: list[TextBlock] = []
    if raw is None:
        return blocks

    for page in raw:
        if page is None:
            continue

        # --- 3.x: dict-like OCRResult with parallel arrays ---
        payload = page
        if not isinstance(payload, dict) and hasattr(page, "json"):
            candidate = page.json
            payload = candidate.get("res", candidate) if isinstance(candidate, dict) else page

        if isinstance(payload, dict) and "rec_texts" in payload:
            texts = payload.get("rec_texts") or []
            scores = payload.get("rec_scores") or []
            polys = payload.get("rec_polys") or payload.get("dt_polys") or []
            for i, text in enumerate(texts):
                score = float(scores[i]) if i < len(scores) else 1.0
                if score < score_threshold:
                    continue
                poly = _coerce_polygon(polys[i]) if i < len(polys) else []
                blocks.append(TextBlock(text=str(text).strip(), confidence=score, polygon=poly))
            continue

        # --- 2.x: [[box, (text, score)], ...] ---
        if isinstance(page, (list, tuple)):
            for entry in page:
                try:
                    box, (text, score) = entry[0], entry[1]
                except (TypeError, ValueError, IndexError):
                    continue
                score = float(score)
                if score < score_threshold:
                    continue
                blocks.append(
                    TextBlock(text=str(text).strip(), confidence=score, polygon=_coerce_polygon(box))
                )

    return [b for b in blocks if b.text]


def _coerce_polygon(poly: Any) -> list[list[float]]:
    try:
        points = poly.tolist() if hasattr(poly, "tolist") else poly
        return [[float(p[0]), float(p[1])] for p in points]
    except (TypeError, ValueError, IndexError):
        return []


# --- input handling -------------------------------------------------------


def load_pages(data: bytes, content_type: str | None, settings: Settings) -> list[np.ndarray]:
    """Decode an upload into a list of RGB page arrays."""
    if not data:
        raise DocumentError("The uploaded file is empty.")
    if len(data) > settings.max_upload_bytes:
        raise DocumentError(f"File exceeds the {settings.max_upload_mb} MB limit.")

    normalised = (content_type or "").split(";")[0].strip().lower()
    is_pdf = normalised in PDF_CONTENT_TYPES or data[:5] == b"%PDF-"

    if is_pdf:
        return _render_pdf(data, settings)
    return [_load_image(data)]


def _load_image(data: bytes) -> np.ndarray:
    try:
        with Image.open(io.BytesIO(data)) as img:
            # EXIF orientation matters: phone photos of receipts are routinely
            # stored rotated, and PaddleOCR reads the pixels, not the tag.
            img = ImageOps.exif_transpose(img)
            return np.array(img.convert("RGB"))
    except Exception as exc:  # noqa: BLE001
        raise DocumentError(f"Could not decode the image: {exc}") from exc


def _render_pdf(data: bytes, settings: Settings) -> list[np.ndarray]:
    try:
        import pypdfium2 as pdfium
    except ImportError as exc:  # pragma: no cover - dependency is pinned
        raise DocumentError("PDF support is unavailable on this deployment.") from exc

    try:
        document = pdfium.PdfDocument(data)
    except Exception as exc:  # noqa: BLE001
        raise DocumentError(f"Could not open the PDF: {exc}") from exc

    try:
        count = len(document)
        if count > settings.max_pdf_pages:
            raise DocumentError(
                f"PDF has {count} pages; this service renders at most {settings.max_pdf_pages}."
            )
        pages = []
        for index in range(count):
            page = document[index]
            bitmap = page.render(scale=settings.pdf_render_scale)
            pages.append(np.array(bitmap.to_pil().convert("RGB")))
        return pages
    finally:
        document.close()
