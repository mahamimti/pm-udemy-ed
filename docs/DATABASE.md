# Database Proposal

This proposal is for the MVP Kanban board and requires user approval before
database implementation begins.

## Board JSON

The API board document follows
[kanban-board.schema.json](./kanban-board.schema.json). A representative
document is in [kanban-board.example.json](./kanban-board.example.json).

It preserves the frontend's current shape:

- `columns` is an ordered array of the five fixed columns.
- Each column contains an ordered `cardIds` array.
- `cards` is an object keyed by card ID.
- Each card contains `id`, `title`, and `details`.

The Part 6 API reads the board with `GET /api/board` and replaces the complete
board atomically with `PUT /api/board`.

The application must enforce relationships that JSON Schema cannot express
across separate properties:

- Column IDs are unique within a board.
- A card ID in a column's `cardIds` exists as a key in `cards`.
- The key in `cards` equals that card's `id`.
- Each card appears in exactly one column.
- Card IDs and column IDs are stable and non-empty.
- Cards are ordered by their position in `cardIds`; columns are ordered by
  their position in `columns`.

## SQLite tables

Use Python's built-in `sqlite3` module for the MVP; no ORM is proposed.

| Table | Columns and constraints |
| --- | --- |
| `users` | `id TEXT PRIMARY KEY`, `username TEXT NOT NULL UNIQUE` |
| `boards` | `id INTEGER PRIMARY KEY`, `user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE` |
| `columns` | `board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE`, `id TEXT NOT NULL`, `title TEXT NOT NULL`, `position INTEGER NOT NULL CHECK(position >= 0)`, `PRIMARY KEY(board_id, id)`, `UNIQUE(board_id, position)` |
| `cards` | `board_id INTEGER NOT NULL`, `id TEXT NOT NULL`, `column_id TEXT NOT NULL`, `title TEXT NOT NULL`, `details TEXT NOT NULL`, `position INTEGER NOT NULL CHECK(position >= 0)`, `PRIMARY KEY(board_id, id)`, `UNIQUE(board_id, column_id, position)`, `FOREIGN KEY(board_id, column_id) REFERENCES columns(board_id, id) ON DELETE CASCADE` |

Column and card IDs are unique within a board, not globally, so every user's
board can be seeded from the same initial board. Schema version 1 used global
IDs; migration 2 rebuilds the `columns` and `cards` tables and keeps their
data.

`boards.user_id` being unique enforces at most one board per user. The five
fixed columns are seeded when a user's board is created; API validation keeps
their count fixed while allowing titles to change.

The API reconstructs the JSON board by reading columns ordered by `position`,
and cards ordered by `position` within each column. Moving a card changes its
`column_id` and position. Multi-row board changes should run in a transaction.
Every SQLite connection must enable foreign-key enforcement.

## MVP user and sign-in boundary

Seed one user row with a stable ID such as `mvp-user` and username `user`; do
not store the hardcoded MVP password in SQLite. The existing sign-in is a
client-side demo gate and does not authenticate requests to FastAPI. For the
local MVP, the backend can map board routes to the single seeded user. This is
not a security boundary: anyone able to reach the local API can address that
board. A future server-authenticated identity must determine the user ID before
the application supports multiple authenticated users.

## Initialization, persistence, and migrations

- Create the database automatically if it does not exist.
- Store it at `/data/kanban.sqlite3` in the container.
- Mount a named Docker volume at `/data` so data survives container rebuilds
  and restarts.
- Use `PRAGMA user_version` to track the database schema version. Migrations
  are numbered and forward-only (`MIGRATIONS` in `backend/database.py`). A new
  database runs all of them; an existing one runs those after its version. All
  pending migrations run in one transaction.
- Use a temporary database path in backend tests so tests do not touch the
  developer's persistent database.

## Validation and errors

Reject malformed board documents before saving them. In addition to the JSON
Schema requirements, validate all cross-reference and uniqueness rules above.
An unknown board, column, or card ID should return a clear not-found error;
invalid board data should return a validation error. Do not partially apply
multi-card updates: validate the whole operation and commit it in one
transaction.

An AI board update is applied only if the stored board still matches the board
sent to the AI. Otherwise the API returns 409 and leaves the board unchanged,
so edits made while the AI was working are never overwritten.

## Decisions requested

1. Approve the board JSON contract and normalized SQLite table structure.
2. Approve the seeded `mvp-user` mapping and accept that the current client-side
   sign-in is not API authentication for this local MVP.
3. Approve `/data/kanban.sqlite3`, a Docker named volume, and
   `PRAGMA user_version` migrations.
