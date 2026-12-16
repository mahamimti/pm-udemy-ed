import json
import os
import sqlite3
from pathlib import Path

from models import BoardData


MVP_USER_ID = "mvp-user"
MVP_USERNAME = "user"
DATABASE_PATH = Path(
    os.environ.get(
        "KANBAN_DB_PATH",
        str(Path(__file__).parent / "data" / "kanban.sqlite3"),
    )
)
INITIAL_BOARD_PATH = Path(__file__).with_name("initial_board.json")

# Forward-only migrations. Migration N moves the schema to version N.
MIGRATIONS = [
    [
        """
        CREATE TABLE users (
            id TEXT PRIMARY KEY,
            username TEXT NOT NULL UNIQUE
        )
        """,
        """
        CREATE TABLE boards (
            id INTEGER PRIMARY KEY,
            user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE
        )
        """,
        """
        CREATE TABLE columns (
            id TEXT PRIMARY KEY,
            board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
            title TEXT NOT NULL,
            position INTEGER NOT NULL CHECK(position >= 0),
            UNIQUE(board_id, position)
        )
        """,
        """
        CREATE TABLE cards (
            id TEXT PRIMARY KEY,
            column_id TEXT NOT NULL REFERENCES columns(id) ON DELETE CASCADE,
            title TEXT NOT NULL,
            details TEXT NOT NULL,
            position INTEGER NOT NULL CHECK(position >= 0),
            UNIQUE(column_id, position)
        )
        """,
    ],
    # Version 2 scopes column and card IDs to their board, so every user's
    # board can use the same IDs.
    [
        "ALTER TABLE cards RENAME TO cards_v1",
        "ALTER TABLE columns RENAME TO columns_v1",
        """
        CREATE TABLE columns (
            board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
            id TEXT NOT NULL,
            title TEXT NOT NULL,
            position INTEGER NOT NULL CHECK(position >= 0),
            PRIMARY KEY (board_id, id),
            UNIQUE(board_id, position)
        )
        """,
        """
        CREATE TABLE cards (
            board_id INTEGER NOT NULL,
            id TEXT NOT NULL,
            column_id TEXT NOT NULL,
            title TEXT NOT NULL,
            details TEXT NOT NULL,
            position INTEGER NOT NULL CHECK(position >= 0),
            PRIMARY KEY (board_id, id),
            UNIQUE(board_id, column_id, position),
            FOREIGN KEY (board_id, column_id)
                REFERENCES columns(board_id, id) ON DELETE CASCADE
        )
        """,
        """
        INSERT INTO columns (board_id, id, title, position)
        SELECT board_id, id, title, position FROM columns_v1
        """,
        """
        INSERT INTO cards (board_id, id, column_id, title, details, position)
        SELECT columns_v1.board_id, cards_v1.id, cards_v1.column_id,
               cards_v1.title, cards_v1.details, cards_v1.position
        FROM cards_v1 JOIN columns_v1 ON columns_v1.id = cards_v1.column_id
        """,
        "DROP TABLE cards_v1",
        "DROP TABLE columns_v1",
    ],
]
SCHEMA_VERSION = len(MIGRATIONS)


class BoardConflictError(RuntimeError):
    pass


def connect_database(path: Path) -> sqlite3.Connection:
    path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(path)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


def _migrate(connection: sqlite3.Connection) -> None:
    version = connection.execute("PRAGMA user_version").fetchone()[0]
    if version > SCHEMA_VERSION:
        raise RuntimeError(f"Database schema version {version} is not supported.")
    if version == SCHEMA_VERSION:
        return

    connection.execute("BEGIN IMMEDIATE")
    try:
        for statements in MIGRATIONS[version:]:
            for statement in statements:
                connection.execute(statement)
        connection.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
        connection.commit()
    except sqlite3.Error:
        connection.rollback()
        raise


def _insert_cards(
    connection: sqlite3.Connection, board_id: int, board: BoardData
) -> None:
    for column in board.columns:
        for position, card_id in enumerate(column.cardIds):
            card = board.cards[card_id]
            connection.execute(
                """
                INSERT INTO cards
                    (board_id, id, column_id, title, details, position)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (board_id, card.id, column.id, card.title, card.details, position),
            )


def _board_id(connection: sqlite3.Connection) -> int:
    board = connection.execute(
        "SELECT id FROM boards WHERE user_id = ?",
        (MVP_USER_ID,),
    ).fetchone()
    if board is None:
        raise LookupError("The MVP user's board does not exist.")
    return board["id"]


def _read_board(connection: sqlite3.Connection, board_id: int) -> BoardData:
    columns = connection.execute(
        "SELECT id, title FROM columns WHERE board_id = ? ORDER BY position",
        (board_id,),
    ).fetchall()
    cards = connection.execute(
        """
        SELECT id, column_id, title, details
        FROM cards
        WHERE board_id = ?
        ORDER BY position
        """,
        (board_id,),
    ).fetchall()
    return BoardData.model_validate(
        {
            "columns": [
                {
                    "id": column["id"],
                    "title": column["title"],
                    "cardIds": [
                        card["id"] for card in cards
                        if card["column_id"] == column["id"]
                    ],
                }
                for column in columns
            ],
            "cards": {
                card["id"]: {
                    "id": card["id"],
                    "title": card["title"],
                    "details": card["details"],
                }
                for card in cards
            },
        }
    )


def initialize_database(path: Path = DATABASE_PATH) -> None:
    connection = connect_database(path)
    try:
        _migrate(connection)
        with connection:
            connection.execute(
                """
                INSERT INTO users (id, username)
                VALUES (?, ?)
                ON CONFLICT(id) DO NOTHING
                """,
                (MVP_USER_ID, MVP_USERNAME),
            )
            user = connection.execute(
                "SELECT id, username FROM users WHERE id = ?",
                (MVP_USER_ID,),
            ).fetchone()
            if user is None or user["username"] != MVP_USERNAME:
                raise RuntimeError("The MVP user record conflicts with existing data.")

            connection.execute(
                "INSERT INTO boards (user_id) VALUES (?) ON CONFLICT(user_id) DO NOTHING",
                (MVP_USER_ID,),
            )
            board_id = connection.execute(
                "SELECT id FROM boards WHERE user_id = ?",
                (MVP_USER_ID,),
            ).fetchone()["id"]
            column_count = connection.execute(
                "SELECT COUNT(*) FROM columns WHERE board_id = ?",
                (board_id,),
            ).fetchone()[0]

            if column_count == 0:
                board = BoardData.model_validate_json(
                    INITIAL_BOARD_PATH.read_text(encoding="utf-8")
                )
                for position, column in enumerate(board.columns):
                    connection.execute(
                        """
                        INSERT INTO columns (board_id, id, title, position)
                        VALUES (?, ?, ?, ?)
                        """,
                        (board_id, column.id, column.title, position),
                    )
                _insert_cards(connection, board_id, board)
            elif column_count != 5:
                raise RuntimeError("The MVP board must contain exactly five columns.")
    finally:
        connection.close()


def get_board(path: Path = DATABASE_PATH) -> BoardData:
    connection = connect_database(path)
    try:
        return _read_board(connection, _board_id(connection))
    finally:
        connection.close()


def replace_board(
    board_data: BoardData,
    path: Path = DATABASE_PATH,
    expected_board: BoardData | None = None,
) -> None:
    """Replace the MVP board atomically.

    With expected_board, raise BoardConflictError instead if the stored board
    no longer matches it.
    """
    connection = connect_database(path)
    try:
        with connection:
            connection.execute("BEGIN IMMEDIATE")
            board_id = _board_id(connection)
            current_board = _read_board(connection, board_id)
            if expected_board is not None and current_board != expected_board:
                raise BoardConflictError(
                    "The board changed while the AI was working. Try again."
                )
            if [column.id for column in current_board.columns] != [
                column.id for column in board_data.columns
            ]:
                raise ValueError("Board column IDs and order are fixed.")

            connection.execute("DELETE FROM cards WHERE board_id = ?", (board_id,))
            for column in board_data.columns:
                connection.execute(
                    "UPDATE columns SET title = ? WHERE board_id = ? AND id = ?",
                    (column.title, board_id, column.id),
                )
            _insert_cards(connection, board_id, board_data)
    finally:
        connection.close()
