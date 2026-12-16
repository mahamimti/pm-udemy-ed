# Backend Agent Guide

## Purpose

The backend is a FastAPI application that serves static files at `/` and API
routes under `/api`.

## Structure

- `app.py` creates the FastAPI application and defines API routes.
- `models.py` defines and validates the board JSON contract.
- `database.py` initializes SQLite, seeds the MVP board, and reads or replaces
  board data.
- `initial_board.json` is the board seeded for the MVP user.
- `static/` contains the statically exported Next.js frontend.
- `openrouter.py` configures and calls the OpenRouter API.
- `pyproject.toml` declares runtime and development dependencies for uv.
- `uv.lock` pins exact dependency versions. Commit it, and run `uv lock
  --upgrade` deliberately to update dependencies.
- `tests/` contains backend pytest tests.

## Commands

Run commands from this directory.

```bash
uv run uvicorn app:app --reload --host 127.0.0.1 --port 8000
uv run pytest
```

## API conventions

- Health and connectivity endpoints live under `/api`.
- `GET /api/board` reads the seeded MVP user's board.
- `PUT /api/board` validates and atomically replaces that board.
- `POST /api/ai/test` sends a prompt to OpenRouter; no body defaults to `2+2`.
- `POST /api/ai/chat` takes `question` and `history` (up to 20 earlier
  messages, sent by the frontend; the backend keeps no chat state). It sends
  the board and history to OpenRouter, validates structured output (`board` is
  null or JSON-encoded board data), and atomically applies an optional board
  update. If the board changed while the AI was working, it returns 409.
- OpenRouter errors return 502, 503, or 504 with OpenRouter's own message in
  `detail`, and are logged.
- The current client-side fake sign-in is not API authentication. Board routes
  are fixed to the MVP user until server-side authentication is designed.
- Successful JSON responses use simple dictionaries.
- Keep secrets in environment variables and out of source code.
- The database path is configured with `KANBAN_DB_PATH`; Docker persists it in
  the `kanban_data` volume.
- Schema changes are new entries in `MIGRATIONS` in `database.py`; never edit
  an existing migration.