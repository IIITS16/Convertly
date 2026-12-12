FROM python:3.13-slim-bookworm

COPY --from=ghcr.io/astral-sh/uv:0.13.14 /uv /bin/uv

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    PATH="/app/.venv/bin:$PATH"

WORKDIR /app

RUN groupadd --gid 10002 workeruser && \
    useradd --uid 10002 --gid workeruser --shell /usr/sbin/nologin --no-create-home workeruser

COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --locked --no-dev --no-install-project

COPY backend/app ./app
COPY workers/entrypoint.sh /usr/local/bin/worker-entrypoint.sh

RUN chmod 0755 /usr/local/bin/worker-entrypoint.sh && \
    chown -R workeruser:workeruser /app

USER workeruser

ENTRYPOINT ["/usr/local/bin/worker-entrypoint.sh"]
CMD ["celery", "-A", "app.tasks.celery_app", "worker", "--loglevel=info"]
