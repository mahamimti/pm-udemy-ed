# Frontend Agent Guide

## Purpose

This directory contains the statically exported Next.js frontend for the
Project Management MVP. It uses FastAPI for persisted Kanban board data.

## Commands

Run commands from this directory.

```bash
npm install
npm run dev
npm run build
npm run lint
npm run test:unit
npm run test:e2e
npm run test:all
```

`npm run dev` starts the Next.js development server. `npm run test:e2e` builds
and starts its own Docker app (Compose project `pm-test`, port 8001, separate
volume), so it never touches the board in the app on port 8000.

## Application structure

- `src/app/page.tsx` renders `AuthGate`.
- `src/components/AuthGate.tsx` gates the board behind the MVP sign-in and
  stores the signed-in marker for the current browser tab session.
- `src/components/SignInForm.tsx` renders the username/password form and
  invalid-credentials message.
- `src/app/layout.tsx` defines metadata and the two Google fonts used by the
  app.
- `src/app/globals.css` imports Tailwind CSS and defines the project color
  variables and base styles.
- `src/components/KanbanBoard.tsx` loads the persisted board and owns its
  optimistic UI updates and board interactions.
- `src/components/KanbanColumn.tsx` renders a fixed column, its cards, rename
  input, and add-card form.
- `src/components/KanbanCard.tsx` renders a draggable card with edit and
  remove actions, and the in-place edit form.
- `src/components/KanbanCardPreview.tsx` renders the drag overlay.
- `src/components/NewCardForm.tsx` owns the add-card form's open state.
- `src/components/AIChatSidebar.tsx` renders the AI chat messages, composer,
  and loading and error states.
- `src/lib/board-api.ts` calls the board and AI chat API routes.
- `src/lib/kanban.ts` defines board types, card movement logic, ID generation,
  and `initialData`, a test fixture that mirrors the backend seed.

## Current behavior

The backend seeds the initial board; `src/lib/kanban.ts` defines the matching
board types and movement helpers.

- The board has five fixed columns.
- Column titles are editable in place. A rename saves on blur or Enter;
  Escape or a blank title restores the previous title.
- Cards can be added to a column.
- Card titles and details can be edited in place. Dragging is off for a card
  while it is being edited.
- Cards can be removed.
- Cards can be reordered in a column or moved between columns with drag and
  drop.
- Board state loads from `GET /api/board` and updates through `PUT /api/board`.
- Board edits persist in SQLite and survive refresh and Docker restarts.
- The fake sign-in accepts the hardcoded MVP credentials `user` / `password`.
- Signed-in state is stored as a marker in `sessionStorage`; credentials are
  not stored. This client-side check is a demo gate, not security.
- The signed-in board includes an AI chat sidebar backed by `POST /api/ai/chat`.
  The sidebar sends its visible messages (up to 20) as history. While the AI
  is working, pending saves finish first and the board is read-only.
- Error messages include the backend's `detail` when it has one.

## Data model

`BoardData` contains:

- `columns`: ordered column objects with `id`, `title`, and ordered `cardIds`.
- `cards`: a record keyed by card ID, where each card has `id`, `title`, and
  `details`.

The column and card IDs are stable identifiers. `moveCard` accepts the active
card ID and a target card or column ID, then returns a new ordered column array.

## Testing

- `src/lib/kanban.test.ts` tests card movement helpers.
- `src/components/KanbanBoard.test.tsx` tests board loading, rename, card
  add, edit, and remove, API error behavior, and the AI chat sidebar,
  including history and the read-only lock.
- `src/components/AuthGate.test.tsx` tests sign-in, invalid credentials,
  session restoration, and log-out.
- `tests/kanban.spec.ts` tests sign-in, session persistence, log-out, board
  loading, rename, add-card, card editing, drag-and-drop (including into an
  empty column), API-backed persistence, and AI chat board refresh (with a
  mocked chat response) in Chromium. Tests reset the test app's board to
  `initialData` and run one at a time.
- `src/test/setup.ts` configures the Vitest DOM environment.
- `vitest.config.ts` runs source tests in jsdom and aliases `@` to `src`.
- `playwright.config.ts` starts the `pm-test` Docker app on port 8001 and runs
  Chromium against it. Docker must be running.

Keep unit tests focused on pure logic and component behavior. Keep browser
tests focused on workflows that require a real page and pointer interaction.

## Styling

The app uses Tailwind CSS 4 and CSS custom properties from
`src/app/globals.css`.

Project colors:

- Accent yellow: `#ecad0a`
- Primary blue: `#209dd7`
- Secondary purple: `#753991`
- Dark navy: `#032147`
- Gray text: `#888888`

Reuse the existing CSS variables and component patterns instead of introducing
a separate styling system.

## Frontend constraints

- Keep the MVP simple and avoid extra features.
- Preserve existing Kanban behavior when adding backend or authentication
  integration.
- Prefer existing components and helpers before adding new abstractions.
- Keep the frontend statically buildable for FastAPI to serve.
- Do not add secrets or environment-dependent behavior to client code.
- Run the relevant tests and lint after frontend changes.
