FROM node:24-trixie-slim AS frontend

WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend .
RUN npm run build


FROM ghcr.io/astral-sh/uv:python3.12-trixie-slim AS runtime

WORKDIR /app

COPY backend/pyproject.toml backend/uv.lock /app/backend/
RUN cd /app/backend && uv sync --locked --no-dev

COPY backend /app/backend
COPY --from=frontend /frontend/out /app/backend/static

EXPOSE 8000

CMD ["uv", "run", "--directory", "/app/backend", "uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000"]
