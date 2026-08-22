"""Alfred Finance - OCR module.

A self-hosted PaddleOCR service. It exposes three levels of output so the same
deployment serves both the PWA and any other automation:

    POST /v1/ocr/text       raw text + line geometry
    POST /v1/ocr/receipt    a parsed receipt, ready to become a transaction
    POST /v1/ocr/statement  parsed bank/e-wallet statement rows

Run locally:  uvicorn app.main:app --reload --port 8080
"""

from __future__ import annotations

import logging
import time
from contextlib import asynccontextmanager
from datetime import date

from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import Settings, get_settings
from .engine import DocumentError, OcrEngine, OcrUnavailableError, load_pages
from .parsers import group_lines, parse_receipt, parse_statement, plain_text
from .schemas import (
    HealthResponse,
    OcrMeta,
    ReceiptResponse,
    StatementResponse,
    TextResponse,
)
from .security import require_api_key

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
logger = logging.getLogger("alfred.ocr")

# Starlette renamed 422 in newer releases; support both so the pin can move.
HTTP_422 = getattr(status, "HTTP_422_UNPROCESSABLE_CONTENT", None) or status.HTTP_422_UNPROCESSABLE_ENTITY

engine: OcrEngine | None = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global engine
    settings = get_settings()

    if not settings.api_key_set and not settings.allow_anonymous:
        raise RuntimeError(
            "No API keys configured. Set ALFRED_OCR_API_KEYS, or set "
            "ALFRED_OCR_ALLOW_ANONYMOUS=true if this service is only reachable "
            "on a private network."
        )
    if settings.allow_anonymous:
        logger.warning("Anonymous access is enabled - do not expose this port publicly.")

    engine = OcrEngine(settings)
    if settings.warmup_on_start:
        engine.warmup()
    try:
        yield
    finally:
        engine.shutdown()


app = FastAPI(
    title="Alfred Finance OCR",
    description="Self-hosted PaddleOCR service for receipts and bank statements.",
    version=get_settings().version,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origin_list,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["X-API-Key", "Authorization", "Content-Type"],
)


@app.exception_handler(DocumentError)
async def document_error_handler(_: Request, exc: DocumentError) -> JSONResponse:
    return JSONResponse(status_code=HTTP_422, content={"detail": str(exc)})


@app.exception_handler(OcrUnavailableError)
async def engine_error_handler(_: Request, exc: OcrUnavailableError) -> JSONResponse:
    return JSONResponse(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, content={"detail": str(exc)})


def _require_engine() -> OcrEngine:
    if engine is None:
        raise HTTPException(status_code=503, detail="Engine is not initialised yet.")
    return engine


async def _read_upload(file: UploadFile, settings: Settings) -> bytes:
    data = await file.read()
    if len(data) > settings.max_upload_bytes:
        raise DocumentError(f"File exceeds the {settings.max_upload_mb} MB limit.")
    return data


def _recognise_document(data: bytes, content_type: str | None, settings: Settings):
    """OCR every page and return (lines, block_count, duration_ms, mean_conf)."""
    ocr = _require_engine()
    started = time.perf_counter()
    pages = load_pages(data, content_type, settings)

    all_lines = []
    total_blocks = 0
    confidences: list[float] = []
    for page_number, page in enumerate(pages, start=1):
        blocks = ocr.recognise(page)
        total_blocks += len(blocks)
        confidences.extend(b.confidence for b in blocks)
        all_lines.extend(group_lines(blocks, page=page_number))

    duration_ms = int((time.perf_counter() - started) * 1000)
    mean_conf = round(sum(confidences) / len(confidences), 4) if confidences else 0.0
    return all_lines, len(pages), total_blocks, duration_ms, mean_conf


def _meta(pages: int, blocks: int, duration_ms: int, mean_conf: float, settings: Settings) -> OcrMeta:
    return OcrMeta(
        pages=pages,
        blocks=blocks,
        duration_ms=duration_ms,
        mean_confidence=mean_conf,
        engine=f"paddleocr:{settings.ocr_version}:{settings.lang}",
    )


@app.get("/health", response_model=HealthResponse, tags=["ops"])
async def health(settings: Settings = Depends(get_settings)) -> HealthResponse:
    """Unauthenticated so a reverse proxy or uptime check can poll it."""
    ready = engine is not None and engine.ready
    return HealthResponse(
        status="ok" if ready else "degraded",
        service=settings.service_name,
        version=settings.version,
        engine_ready=ready,
        engine_error=engine.load_error if engine else "engine not initialised",
        lang=settings.lang,
        ocr_version=settings.ocr_version,
        device=settings.device,
    )


@app.post("/v1/ocr/text", response_model=TextResponse, tags=["ocr"])
async def ocr_text(
    file: UploadFile = File(..., description="Image or PDF to read"),
    include_blocks: bool = Form(False, description="Also return per-detection geometry"),
    settings: Settings = Depends(get_settings),
    _: str = Depends(require_api_key),
) -> TextResponse:
    """Raw OCR. Use this when you want to do your own parsing downstream."""
    data = await _read_upload(file, settings)
    lines, pages, blocks, duration_ms, mean_conf = _recognise_document(data, file.content_type, settings)

    return TextResponse(
        meta=_meta(pages, blocks, duration_ms, mean_conf, settings),
        text=plain_text(lines),
        lines=[ln.to_dict() for ln in lines],
        blocks=[b.to_dict() for ln in lines for b in ln.blocks] if include_blocks else None,
    )


@app.post("/v1/ocr/receipt", response_model=ReceiptResponse, tags=["ocr"])
async def ocr_receipt(
    file: UploadFile = File(..., description="Photo or scan of a receipt"),
    include_lines: bool = Form(False),
    reference_date: str | None = Form(
        None, description="ISO date used to resolve 2-digit years; defaults to today"
    ),
    settings: Settings = Depends(get_settings),
    _: str = Depends(require_api_key),
) -> ReceiptResponse:
    """Parse a receipt into merchant / date / total / line items."""
    data = await _read_upload(file, settings)
    lines, pages, blocks, duration_ms, mean_conf = _recognise_document(data, file.content_type, settings)
    result = parse_receipt(lines, reference_date=_parse_reference(reference_date))

    return ReceiptResponse(
        meta=_meta(pages, blocks, duration_ms, mean_conf, settings),
        receipt=result.to_dict(),
        text=plain_text(lines),
        lines=[ln.to_dict() for ln in lines] if include_lines else None,
    )


@app.post("/v1/ocr/statement", response_model=StatementResponse, tags=["ocr"])
async def ocr_statement(
    file: UploadFile = File(..., description="Statement image or PDF"),
    bank: str | None = Form(None, description="Force a bank profile, e.g. BPI"),
    include_text: bool = Form(False),
    reference_date: str | None = Form(None),
    settings: Settings = Depends(get_settings),
    _: str = Depends(require_api_key),
) -> StatementResponse:
    """Parse a bank or e-wallet statement into transaction rows."""
    data = await _read_upload(file, settings)
    lines, pages, blocks, duration_ms, mean_conf = _recognise_document(data, file.content_type, settings)
    result = parse_statement(lines, bank=bank, reference_date=_parse_reference(reference_date))

    return StatementResponse(
        meta=_meta(pages, blocks, duration_ms, mean_conf, settings),
        statement=result.to_dict(),
        text=plain_text(lines) if include_text else None,
    )


def _parse_reference(value: str | None) -> date | None:
    if not value:
        return None
    try:
        return date.fromisoformat(value)
    except ValueError as exc:
        raise DocumentError(f"reference_date must be an ISO date (YYYY-MM-DD): {value}") from exc
