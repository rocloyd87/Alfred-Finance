"""Runtime configuration for the Alfred OCR module.

Every value is overridable through the environment so the same image can run
locally, on the Hetzner VPS, or inside CI without a rebuild.
"""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="ALFRED_OCR_", env_file=".env", extra="ignore")

    # --- Service identity -------------------------------------------------
    service_name: str = "alfred-ocr"
    version: str = "1.0.0"

    # --- Auth -------------------------------------------------------------
    # Comma separated list. Empty means the service refuses to start unless
    # allow_anonymous is explicitly turned on (see main.py).
    api_keys: str = ""
    allow_anonymous: bool = False

    # --- CORS -------------------------------------------------------------
    # The PWA is served from GitHub Pages, so the browser needs an explicit
    # origin allowlist. Comma separated, no trailing slashes.
    cors_origins: str = "http://localhost:8000,http://127.0.0.1:8000"

    # --- Engine -----------------------------------------------------------
    lang: str = "en"
    ocr_version: str = "PP-OCRv5"
    device: str = "cpu"
    cpu_threads: int = 4
    # The doc-orientation / unwarping / textline-orientation sub-models roughly
    # double cold-start and per-page latency. Receipts photographed by hand do
    # benefit from textline orientation, so that one defaults on.
    use_doc_orientation_classify: bool = False
    use_doc_unwarping: bool = False
    use_textline_orientation: bool = True
    text_score_threshold: float = 0.5
    warmup_on_start: bool = True

    # --- Limits -----------------------------------------------------------
    max_upload_mb: int = 15
    max_pdf_pages: int = 20
    pdf_render_scale: float = 2.0
    # PaddleOCR is not thread safe; requests are serialised onto a single
    # worker thread and queued behind this many seconds before giving up.
    request_timeout_seconds: int = 120

    @property
    def api_key_set(self) -> set[str]:
        return {k.strip() for k in self.api_keys.split(",") if k.strip()}

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.cors_origins.split(",") if o.strip()]

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024


@lru_cache
def get_settings() -> Settings:
    return Settings()
