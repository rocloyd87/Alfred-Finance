"""Response models. Documented here so the OpenAPI schema at /docs is usable
as the contract for any automation calling this service."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    status: str = Field(description="ok | degraded")
    service: str
    version: str
    engine_ready: bool
    engine_error: str | None = None
    lang: str
    ocr_version: str
    device: str


class OcrMeta(BaseModel):
    pages: int
    blocks: int
    duration_ms: int
    mean_confidence: float
    engine: str


class TextResponse(BaseModel):
    meta: OcrMeta
    text: str
    lines: list[dict[str, Any]]
    blocks: list[dict[str, Any]] | None = None


class ReceiptResponse(BaseModel):
    meta: OcrMeta
    receipt: dict[str, Any]
    text: str
    lines: list[dict[str, Any]] | None = None


class StatementResponse(BaseModel):
    meta: OcrMeta
    statement: dict[str, Any]
    text: str | None = None


class ErrorResponse(BaseModel):
    detail: str
