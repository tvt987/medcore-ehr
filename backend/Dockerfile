FROM python:3.12-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

# Create non-root runtime user for hardened container execution
RUN groupadd --system medcore && useradd --system --gid medcore --home /app medcore

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY medcore_api ./medcore_api

RUN chown -R medcore:medcore /app
USER medcore

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=3)" || exit 1

CMD ["uvicorn", "medcore_api.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "2"]
