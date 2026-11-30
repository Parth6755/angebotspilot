FROM node:24-slim AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:0.11 /uv /usr/local/bin/uv
RUN apt-get update && apt-get install -y --no-install-recommends libglib2.0-0 libgomp1 && rm -rf /var/lib/apt/lists/*
WORKDIR /srv/backend
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --frozen --no-dev --no-cache
ENV PATH="/srv/backend/.venv/bin:$PATH" PYTHONUNBUFFERED=1 DATA_DIR=/tmp/data STATIC_DIR=/srv/frontend/dist SECURE_COOKIE=true
# Load the OCR models once so they are part of the image, not downloaded at runtime
RUN python -c "from rapidocr import RapidOCR; RapidOCR()"
COPY backend/app ./app
COPY backend/eval/scorecard.json ./eval/scorecard.json
COPY --from=web /web/dist /srv/frontend/dist
RUN useradd --uid 10001 --no-create-home app && mkdir -p /tmp/data && chown app /tmp/data
USER app
EXPOSE 8080
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8080}"]
