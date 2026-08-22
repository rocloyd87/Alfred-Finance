# Alfred Finance - OCR module
#
# CPU-only image. PaddleOCR pulls model weights on first use, so the model
# cache lives on a named volume (see deploy/hetzner/docker-compose.yml) and a
# container restart does not re-download several hundred MB.

FROM python:3.11-slim AS runtime

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1 \
    HOME=/home/alfred \
    PADDLE_PDX_CACHE_HOME=/home/alfred/.paddlex \
    OMP_NUM_THREADS=4

# libgomp1  - Paddle's OpenMP runtime
# libgl1 / libglib2.0-0 / libsm6 / libxext6 - OpenCV runtime pulled in by PaddleOCR
# curl - container healthcheck
RUN apt-get update && apt-get install --no-install-recommends -y \
        libgomp1 \
        libgl1 \
        libglib2.0-0 \
        libsm6 \
        libxext6 \
        curl \
    && rm -rf /var/lib/apt/lists/*

RUN useradd --create-home --home-dir /home/alfred --shell /usr/sbin/nologin alfred

WORKDIR /app

# Dependencies first so application edits do not invalidate the (large) wheel layer.
COPY requirements.txt requirements-base.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app

RUN mkdir -p /home/alfred/.paddlex && chown -R alfred:alfred /home/alfred /app
USER alfred

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=10s --start-period=180s --retries=3 \
    CMD curl -fsS http://127.0.0.1:8080/health || exit 1

# One uvicorn worker on purpose: PaddleOCR holds the model in process memory
# and is not thread safe. Scale with replicas, not workers.
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8080", "--workers", "1"]
