# Code Review

Date: 2026-12-16

Scope: the whole repository as it stands in the working tree, including
uncommitted work: backend, frontend, Docker setup, scripts, tests, and docs.

Method: every source, test, and config file was read in full. Findings were
checked against the running app, `docker compose config`, `npm audit`, and
`npm outdated`. The test suites pass: backend 18, frontend unit 15, browser 7.

## Summary

The MVP is in good shape. Board validation is strict and atomic, the frontend
saves optimistically and rolls back on failure, and every business requirement
is met except manual card editing. The most important risks are:

1. Almost all of the project is uncommitted.
2. An AI chat request can silently overwrite edits made while the AI is
   thinking.
3. The browser tests wipe the real board in the running app.

## Fix status

Updated 2026-12-16. All high and medium findings are addressed:

- H1: fixed. The work is committed on the `mvp-implementation` branch.
- H2: fixed. The board is read-only while the AI works, pending saves finish
  before the question is sent, and the backend returns 409 instead of
  overwriting a board that changed.
- H3: fixed. `npm run test:e2e` starts a separate `pm-test` app on port 8001
  with its own volume, and runs tests one at a time.
- M1: fixed. The app is published on `127.0.0.1` only.
- M2: fixed. Renames save on blur or Enter; blank titles are rejected by the
  UI, the API, and the schema.
- M3: fixed. The frontend sends up to 20 visible messages as history, and the
  backend keeps no chat state.
- M4: fixed. OpenRouter's error message is logged and shown in the UI.
- M5: fixed. Schema version 2 scopes IDs per board; existing databases migrate
  with their data.
- M6: partly fixed. Vulnerabilities went from 27 to 7 (Next.js 16.5, React
  19.3, in-range updates). The remaining 7 are in Vitest 3, a test-only tool;
  fixing them needs Vitest 5 and Vite 8, a separate upgrade.
- M7: fixed. Cards can be edited in place (Part 11).

The Next.js 16.5 build also type-checks test files, which exposed missing
Vitest type declarations; `src/test/setup.ts` now provides them.

The low findings and nits below are still open.

## High

### H1. Almost all work is uncommitted

- Where: the whole repository. `git status` shows 43 changed or untracked
  entries, including all of `backend/`, the Dockerfile, the scripts, and the
  chat and sign-in components. The last commit is the starting point.
- Impact: one mistaken `git checkout`, `git clean`, or disk problem loses
  Parts 2 to 10 of the plan. There is also no history to compare against when
  something breaks.
- Action: commit the current state now, then commit after each fix below.

### H2. AI chat can overwrite concurrent board edits

- Where: `backend/app.py:73` reads the board, waits up to 30 seconds for
  OpenRouter, then `backend/app.py:152` replaces the board without checking
  whether it changed in the meantime. In the frontend, the board stays
  editable while the AI request is in flight (`AIChatSidebar.tsx` never tells
  `KanbanBoard.tsx` it is busy).
- Failure scenarios:
  - The user asks the AI something, then drags a card while it thinks. The
    drag is saved, then the AI's board, built from the older state, replaces
    it. The drag is lost.
  - A save still queued in `KanbanBoard.tsx` finishes after the AI response.
    The server keeps the queued save, but the UI shows the AI board, because
    `onBoardUpdate` bumped `saveVersionRef`. The UI and the database disagree
    until a refresh.
- Action:
  - Frontend: make the board read-only while an AI request is in flight, and
    wait for the save queue to drain before sending the question.
  - Backend: inside the `replace_board` transaction, compare the stored board
    with the board sent to the AI and return 409 if it changed.
  - Add a backend test for the 409 case.

### H3. Browser tests wipe the real board

- Where: `frontend/tests/kanban.spec.ts:11-19` resets the board to
  `initialData` before and after every test, against
  `http://127.0.0.1:8000`, the same app and Docker volume the user works in.
- Impact: running `npm run test:e2e` destroys the user's real board. Tests
  also share one server-side board, so running copies in parallel is flaky:
  some drops registered no target with parallel workers but never with one.
- Action:
  - Run browser tests against a separate Compose project with its own port
    and throwaway volume, for example `docker compose -p pm-test` on port
    8001, and point `PLAYWRIGHT_BASE_URL` at it.
  - Set `workers: 1` in `playwright.config.ts`, because the tests share
    server state.

## Medium

### M1. The unauthenticated API is reachable from the local network

- Where: `docker-compose.yml` publishes `"8000:8000"`, which binds all
  interfaces. `docker compose ps` confirms `0.0.0.0:8000`.
- Impact: anyone on the same network can read and overwrite the board and use
  up the OpenRouter key's quota through `/api/ai/chat` and `/api/ai/test`.
  The sign-in is client-side only, so it does not protect the API.
- Action: publish `"127.0.0.1:8000:8000"`.

### M2. Column rename saves on every keystroke and accepts empty titles

- Where: `KanbanColumn.tsx:44` calls `onRename` on every change, and each call
  runs `commitBoard`, which queues a `PUT /api/board`. `Column.title` in
  `backend/models.py:18` and the JSON schema have no minimum length.
- Impact: typing a 10-character name sends 10 full-board saves and flashes
  "Saving changes...". Clearing the input saves a blank column title.
- Action: keep a local draft in `KanbanColumn`, commit on blur or Enter, and
  restore the old title if the draft is blank. Add `min_length=1` to
  `Column.title` and `minLength: 1` to the schema.

### M3. Chat history is server memory: unbounded, lost on restart, kept after log-out

- Where: `backend/app.py:35` and `:157-158` keep history in a dict that only
  grows. The sidebar keeps its own copy in component state
  (`AIChatSidebar.tsx:15`).
- Impact:
  - Every question resends the full history, so requests grow without limit.
    Eventually they hit the model's context limit or free-tier limits.
  - After log-out or refresh, the sidebar is empty, but the AI still
    remembers the hidden conversation. After a container restart, the AI
    forgets everything.
- Action: the simplest fix is to have the frontend send its visible messages,
  capped to the last 20, with each question. Then delete `conversation_history`
  from the backend. History then always matches what the user sees, and the
  backend holds no session state.

### M4. Upstream error details are thrown away

- Where: `backend/openrouter.py:89-92` keeps only the status code, and nothing
  is logged. `frontend/src/lib/board-api.ts:43-45` shows only the HTTP status
  and ignores the backend's `detail`.
- Impact: when OpenRouter withdrew the free model, the UI showed "AI request
  failed (HTTP 502)" and the backend showed "OpenRouter returned HTTP 404".
  OpenRouter's actual explanation, "This model is unavailable for free",
  needed a manual request to find.
- Action: log OpenRouter's error message on the server (it contains no
  secrets) and include it in the `detail`. Have the frontend show `detail`
  when the response includes one.

### M5. The database schema cannot hold a second user's board

- Where: `backend/database.py:56-76`. `columns.id` and `cards.id` are global
  primary keys.
- Impact: `AGENTS.md` requires the database to support multiple users later.
  Seeding a second user from `initial_board.json` fails, because `col-backlog`
  and the other column IDs already exist. Two users could also never share a
  card ID.
- Action: add schema version 2 that scopes IDs per board, with primary keys
  `(board_id, id)` for columns and cards. Use the existing `PRAGMA
  user_version` migration path. Do this before real data accumulates, and
  update `docs/DATABASE.md`.

### M6. Frontend dependencies have known vulnerabilities

- Where: `frontend/package.json`. `npm audit` reports 27 vulnerabilities
  (5 critical, 14 high).
- Impact: low at runtime. Almost all are in build and test tools (Vitest,
  Vite, Rollup, ESLint dependencies). The critical issue in `next` affects
  request rewriting in the Next.js server, which this static export does not
  run. They still run on developer machines and in the Docker build.
- Action: update `next` and `eslint-config-next` to 16.5.x, run `npm update`
  and `npm audit fix`, then rerun all test suites. Plan the major upgrades
  (Vitest 5, ESLint 10, TypeScript 7) separately.

### M7. Cards cannot be edited by hand

- Where: `KanbanCard.tsx` has only a remove action.
- Impact: the business requirement says cards can be edited. Today only the AI
  can edit them.
- Action: already planned as Part 11 in `docs/PLAN.md`.

## Low

### L1. Cards cannot be moved with the keyboard

- Where: `KanbanBoard.tsx:62-66` registers only `PointerSensor`.
- Action: add `KeyboardSensor` with `sortableKeyboardCoordinates`. Keyboard
  drags have no pointer position, so `pointerWithin` finds nothing. Use a
  collision function that tries `pointerWithin` and falls back to
  `closestCorners`.

### L2. The README omits the `.env` setup

- Where: `README.md`. `docker-compose.yml` requires `.env`, and Compose
  refuses to start without it.
- Action: add one line: create `.env` in the project root containing
  `OPENROUTER_API_KEY=...`.

### L3. Leftover scaffolding endpoint

- Where: `backend/app.py:42-44` (`/api/hello`) and its test. Nothing in the
  frontend uses it.
- Action: remove both. Keep `/api/ai/test`; it is the documented
  connectivity check.

### L4. A placeholder is stored as card data

- Where: `KanbanBoard.tsx:139` saves `"No details yet."` as a card's details
  when the field is left blank.
- Impact: the AI and any future edit form see the placeholder as real text.
- Action: store an empty string and show the placeholder only when rendering.

### L5. Test-client deprecation warning

- Where: backend tests warn that Starlette's test client wants `httpx2`
  instead of `httpx`.
- Action: no change now. Handle it during the next deliberate
  `uv lock --upgrade`.

## Nits

- `frontend/src/lib/kanban.ts:162`: `createId` uses `Math.random`;
  `crypto.randomUUID()` is simpler and collision-safe.
- `backend/app.py:131-133` strips a leading `` ```json `` fence but not a
  bare `` ``` `` fence.
- `backend/database.py:167-176` runs one cards query per column. It is fine
  at five columns; a single query ordered by column and position would be
  simpler.
- `backend/pyproject.toml` lists `httpx` in both runtime dependencies and the
  dev group; the dev entry is redundant.
- The container runs as root. This is acceptable for local use; add a non-root
  user if the app is ever deployed.

## What works well

- `BoardData` validation covers cross-references, uniqueness, and the
  five-column rule, and board replacement is atomic. Tests prove that invalid
  updates make no partial change.
- Schema versioning through `PRAGMA user_version` gives a clear migration
  path.
- Optimistic UI updates have a serialized save queue and roll back on
  failure.
- AI output is validated twice, first as structured output and then as a
  board, before anything is saved.
- Secrets stay out of the repo and the image (`.gitignore`, `.dockerignore`),
  and the dependency lock files make builds reproducible.
- The code is small, readable, and follows the project's keep-it-simple rule.

## Action plan

Do these in order, committing and running the relevant tests after each step.

1. Commit the current work (H1).
2. Bind the port to `127.0.0.1` and add the `.env` line to the README (M1, L2).
3. Isolate browser tests from the real app and run them with one worker (H3).
4. Fix the AI chat lost-update race in the frontend and backend, with a test
   (H2).
5. Move chat history to the frontend, capped, and remove server history (M3).
6. Surface upstream error details in logs and the UI (M4).
7. Commit column titles on blur or Enter and reject empty titles (M2).
8. Update frontend dependencies and rerun all suites (M6).
9. Build manual card editing, Part 11 (M7).
10. Migrate the schema to per-board IDs (M5).
11. Clean up the low items and nits as time allows (L1, L3, L4, L5, nits).
