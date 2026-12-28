# The API, for Google Cloud Run or any other container host.
FROM python:3.13-slim

ENV PYTHONUNBUFFERED=1 \
    HF_HOME=/app/.cache/huggingface \
    NUMBA_CPU_NAME=generic

WORKDIR /app

# CPU-only torch first, otherwise pip downloads several GB of GPU libraries
RUN pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# The app user must own the cache: numba refuses to start without a writable one
RUN useradd --uid 1000 app && mkdir .cache && chown app .cache
ENV NUMBA_CACHE_DIR=/app/.cache/numba
USER app

COPY ml ml
# Store the embedding model and compiled code in the image, so a cold start does neither
RUN python -c "from ml.topic_modeling import warmup; warmup()"
ENV HF_HUB_OFFLINE=1

COPY backend backend

# The proxy in front of the container sets the visitor's address
CMD ["sh", "-c", "exec uvicorn backend.api:app --host 0.0.0.0 --port ${PORT:-8080} --proxy-headers --forwarded-allow-ips='*'"]
