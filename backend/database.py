import json
import os
import sqlite3
from pathlib import Path

from models import BoardData


MVP_USER_ID = "mvp-user"
MVP_USERNAME = "user"
SCHEMA_VERSION = 1
DATABASE_PATH = Path(
    os.environ.get(
        "KANBAN_DB_PATH",
        str(Path(__file__).parent / "data" / "kanban.sqlite3"),
    )
)
INITIAL_BOARD_PATH = Path(__file__).with_name("initial_board.json")


def connect_database(path: Path) -> sqlite3.Connection:
    path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(path)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


def _create_schema(connection: sqlite3.Connection) -> None:
    version = connection.execute("PRAGMA user_version").fetchone()[0]
    if version > SCHEMA_VERSION:
        raise RuntimeError(f"Database schema version {version} is not supported.")
    if version == SCHEMA_VERSION:
        return

    connection.execute("BEGIN IMMEDIATE")
    try:
        connection.execute(
            """
            CREATE TABLE users (
                id TEXT PRIMARY KEY,
                username TEXT NOT NULL UNIQUE
            )
            """
        )
        connection.execute(
            """
            CREATE TABLE boards (
                id INTEGER PRIMARY KEY,
                user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE
            )
            """
        )
        connection.execute(
            """
            CREATE TABLE columns (
                id TEXT PRIMARY KEY,
                board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
                title TEXT NOT NULL,
                position INTEGER NOT NULL CHECK(position >= 0),
                UNIQUE(board_id, position)
            )
            """
        )
        connection.execute(
            """
            CREATE TABLE cards (
                id TEXT PRIMARY KEY,
                column_id TEXT NOT NULL REFERENCES columns(id) ON DELETE CASCADE,
                title TEXT NOT NULL,
                details TEXT NOT NULL,
                position INTEGER NOT NULL CHECK(position >= 0),
                UNIQUE(column_id, position)
            )
            """
        )
        connection.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
        connection.commit()
    except sqlite3.Error:
        connection.rollback()
        raise


def initialize_database(path: Path = DATABASE_PATH) -> None:
    connection = connect_database(path)
    try:
        _create_schema(connection)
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
                        INSERT INTO columns (id, board_id, title, position)
                        VALUES (?, ?, ?, ?)
                        """,
                        (column.id, board_id, column.title, position),
                    )
                    for card_position, card_id in enumerate(column.cardIds):
                        card = board.cards[card_id]
                        connection.execute(
                            """
                            INSERT INTO cards
                                (id, column_id, title, details, position)
                            VALUES (?, ?, ?, ?, ?)
                            """,
                            (
                                card.id,
                                column.id,
                                card.title,
                                card.details,
                                card_position,
                            ),
                        )
            elif column_count != 5:
                raise RuntimeError("The MVP board must contain exactly five columns.")
    finally:
        connection.close()


def get_board(path: Path = DATABASE_PATH) -> BoardData:
    connection = connect_database(path)
    try:
        board = connection.execute(
            "SELECT id FROM boards WHERE user_id = ?",
            (MVP_USER_ID,),
        ).fetchone()
        if board is None:
            raise LookupError("The MVP user's board does not exist.")

        columns = connection.execute(
            "SELECT id, title FROM columns WHERE board_id = ? ORDER BY position",
            (board["id"],),
        ).fetchall()
        cards: dict[str, dict[str, str]] = {}
        board_columns = []
        for column in columns:
            column_cards = connection.execute(
                """
                SELECT id, title, details
                FROM cards
                WHERE column_id = ?
                ORDER BY position
                """,
                (column["id"],),
            ).fetchall()
            card_ids = []
            for card in column_cards:
                card_ids.append(card["id"])
                cards[card["id"]] = {
                    "id": card["id"],
                    "title": card["title"],
                    "details": card["details"],
                }
            board_columns.append(
                {
                    "id": column["id"],
                    "title": column["title"],
                    "cardIds": card_ids,
                }
            )
        return BoardData.model_validate({"columns": board_columns, "cards": cards})
    finally:
        connection.close()


def replace_board(board_data: BoardData, path: Path = DATABASE_PATH) -> None:
    connection = connect_database(path)
    try:
        with connection:
            board = connection.execute(
                "SELECT id FROM boards WHERE user_id = ?",
                (MVP_USER_ID,),
            ).fetchone()
            if board is None:
                raise LookupError("The MVP user's board does not exist.")

            current_columns = connection.execute(
                "SELECT id FROM columns WHERE board_id = ? ORDER BY position",
                (board["id"],),
            ).fetchall()
            if [row["id"] for row in current_columns] != [
                column.id for column in board_data.columns
            ]:
                raise ValueError("Board column IDs and order are fixed.")

            connection.execute(
                """
                DELETE FROM cards
                WHERE column_id IN (
                    SELECT id FROM columns WHERE board_id = ?
                )
                """,
                (board["id"],),
            )
            for position, column in enumerate(board_data.columns):
                connection.execute(
                    "UPDATE columns SET title = ?, position = ? WHERE id = ?",
                    (column.title, position, column.id),
                )
                for card_position, card_id in enumerate(column.cardIds):
                    card = board_data.cards[card_id]
                    connection.execute(
                        """
                        INSERT INTO cards
                            (id, column_id, title, details, position)
                        VALUES (?, ?, ?, ?, ?)
                        """,
                        (
                            card.id,
                            column.id,
                            card.title,
                            card.details,
                            card_position,
                        ),
                    )
    finally:
        connection.close()
