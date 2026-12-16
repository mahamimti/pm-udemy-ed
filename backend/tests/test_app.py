import sqlite3
import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
import httpx

from app import create_app
from database import (
    INITIAL_BOARD_PATH,
    MIGRATIONS,
    get_board,
    initialize_database,
    replace_board,
)
from openrouter import OpenRouterClient


@pytest.fixture
def database_path(tmp_path: Path) -> Path:
    return tmp_path / "kanban.sqlite3"


@pytest.fixture
def client(database_path: Path):
    with TestClient(create_app(database_path)) as test_client:
        yield test_client


def test_health(client: TestClient) -> None:
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_hello(client: TestClient) -> None:
    response = client.get("/api/hello")
    assert response.status_code == 200
    assert response.json() == {"message": "Hello from the FastAPI backend"}


def test_index(client: TestClient) -> None:
    response = client.get("/")
    assert response.status_code == 200
    assert "Kanban Studio" in response.text


def test_missing_database_is_created_and_seeded(
    client: TestClient, database_path: Path
) -> None:
    board = client.get("/api/board")

    assert database_path.exists()
    assert board.status_code == 200
    assert len(board.json()["columns"]) == 5
    assert len(board.json()["cards"]) == 8


def test_board_changes_and_persists_after_app_restart(
    client: TestClient, database_path: Path
) -> None:
    board = client.get("/api/board").json()
    board["columns"][0]["title"] = "To do"
    board["columns"][0]["cardIds"] = ["card-new", "card-3", "card-1"]
    board["columns"][1]["cardIds"] = []
    board["cards"].pop("card-2")
    board["cards"]["card-1"]["title"] = "Updated roadmap themes"
    board["cards"]["card-1"]["details"] = "Updated through the API."
    board["cards"]["card-new"] = {
        "id": "card-new",
        "title": "New task",
        "details": "Created through the API.",
    }

    updated = client.put("/api/board", json=board)

    assert updated.status_code == 200
    assert updated.json() == board

    with TestClient(create_app(database_path)) as restarted_client:
        persisted = restarted_client.get("/api/board")

    assert persisted.status_code == 200
    assert persisted.json() == board


def test_invalid_board_does_not_partially_update(
    client: TestClient,
) -> None:
    original = client.get("/api/board").json()
    invalid = {
        **original,
        "columns": [
            {
                **original["columns"][0],
                "cardIds": ["missing-card"],
            },
            *original["columns"][1:],
        ],
    }

    response = client.put("/api/board", json=invalid)

    assert response.status_code == 422
    assert client.get("/api/board").json() == original
    malformed = client.put("/api/board", json={"columns": [], "cards": {}})
    assert malformed.status_code == 422


def test_fixed_column_order_and_user_scope_cannot_be_changed(
    client: TestClient,
) -> None:
    board = client.get("/api/board").json()
    reordered = {**board, "columns": list(reversed(board["columns"]))}
    assert client.put("/api/board", json=reordered).status_code == 422

    with_user_scope = {**board, "user_id": "another-user"}
    assert client.put("/api/board", json=with_user_scope).status_code == 422


def test_database_enforces_one_board_per_user(
    client: TestClient, database_path: Path
) -> None:
    with sqlite3.connect(database_path) as connection:
        with pytest.raises(sqlite3.IntegrityError):
            connection.execute(
                "INSERT INTO boards (user_id) VALUES (?)",
                ("mvp-user",),
            )


def test_openrouter_request_construction_and_response_parsing() -> None:
    def handle_request(request: httpx.Request) -> httpx.Response:
        assert request.headers["authorization"] == "Bearer test-key"
        assert request.url == "https://openrouter.ai/api/v1/chat/completions"
        payload = json.loads(request.content)
        assert payload["model"] == "nvidia/nemotron-3.5-super-vl:free"
        assert payload["messages"] == [
            {"role": "user", "content": "2+2"}
        ]
        return httpx.Response(
            200,
            json={
                "choices": [
                    {"message": {"content": "4"}},
                ]
            },
        )

    client = OpenRouterClient(
        api_key="test-key",
        transport=httpx.MockTransport(handle_request),
    )

    assert client.chat("2+2") == "4"


def test_ai_test_endpoint_with_mocked_openrouter(tmp_path: Path) -> None:
    def handle_request(_: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "choices": [
                    {"message": {"content": "The answer is 4."}},
                ]
            },
        )

    openrouter = OpenRouterClient(
        api_key="test-key",
        transport=httpx.MockTransport(handle_request),
    )
    with TestClient(
        create_app(tmp_path / "ai.sqlite3", openrouter_client=openrouter)
    ) as test_client:
        response = test_client.post("/api/ai/test", json={"prompt": "2+2"})

    assert response.status_code == 200
    assert response.json() == {"response": "The answer is 4."}


def test_missing_openrouter_key_returns_clear_error(tmp_path: Path) -> None:
    openrouter = OpenRouterClient(api_key="")
    with TestClient(
        create_app(tmp_path / "missing-key.sqlite3", openrouter_client=openrouter)
    ) as test_client:
        response = test_client.post("/api/ai/test")

    assert response.status_code == 503
    assert "OPENROUTER_API_KEY" in response.json()["detail"]
    assert "test-key" not in response.text


def test_openrouter_timeout_is_reported(tmp_path: Path) -> None:
    def handle_request(_: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("timed out")

    openrouter = OpenRouterClient(
        api_key="test-key",
        transport=httpx.MockTransport(handle_request),
    )
    with TestClient(
        create_app(tmp_path / "timeout.sqlite3", openrouter_client=openrouter)
    ) as test_client:
        response = test_client.post("/api/ai/test", json={"prompt": "2+2"})

    assert response.status_code == 504
    assert "timeout" in response.json()["detail"].lower()


def test_openrouter_upstream_error_is_reported(tmp_path: Path) -> None:
    def handle_request(_: httpx.Request) -> httpx.Response:
        return httpx.Response(500, text="secret upstream details")

    openrouter = OpenRouterClient(
        api_key="test-key",
        transport=httpx.MockTransport(handle_request),
    )
    with TestClient(
        create_app(tmp_path / "upstream.sqlite3", openrouter_client=openrouter)
    ) as test_client:
        response = test_client.post("/api/ai/test", json={"prompt": "2+2"})

    assert response.status_code == 502
    assert "secret upstream details" not in response.text


def mock_ai_app(tmp_path: Path, responses):
    calls = []

    def handle_request(request: httpx.Request) -> httpx.Response:
        calls.append(json.loads(request.content))
        return httpx.Response(
            200,
            json={
                "choices": [
                    {"message": {"content": json.dumps(responses.pop(0))}},
                ]
            },
        )

    openrouter = OpenRouterClient(
        api_key="test-key",
        transport=httpx.MockTransport(handle_request),
    )
    app = create_app(tmp_path / "chat.sqlite3", openrouter_client=openrouter)
    return app, calls


def test_ai_chat_noop_includes_board_and_history(tmp_path: Path) -> None:
    app, calls = mock_ai_app(
        tmp_path,
        [
            {"response": "No changes needed.", "board": None},
            {"response": "Still no changes.", "board": None},
        ],
    )
    history = [
        {"role": "user", "content": "What should I work on?"},
        {"role": "assistant", "content": "No changes needed."},
    ]
    with TestClient(app) as test_client:
        first = test_client.post(
            "/api/ai/chat",
            json={"question": "What should I work on?"},
        )
        second = test_client.post(
            "/api/ai/chat",
            json={"question": "Summarize the board.", "history": history},
        )

    assert first.status_code == 200
    assert second.status_code == 200
    assert first.json()["board"] == second.json()["board"]
    assert len(calls[0]["messages"]) == 2
    request_messages = calls[1]["messages"]
    assert request_messages[1:] == [
        *history,
        {"role": "user", "content": "Summarize the board."},
    ]
    assert "Current board:" in request_messages[0]["content"]
    response_schema = calls[1]["response_format"]["json_schema"]["schema"]
    assert response_schema["required"] == ["response", "board"]
    assert response_schema["properties"]["board"]["anyOf"] == [
        {"type": "string"},
        {"type": "null"},
    ]


def test_ai_chat_creates_card(tmp_path: Path) -> None:
    app, _ = mock_ai_app(tmp_path, [])
    with TestClient(app) as test_client:
        original = test_client.get("/api/board").json()
        board = json.loads(json.dumps(original))
        card_id = "card-ai-created"
        board["cards"][card_id] = {
            "id": card_id,
            "title": "AI-created task",
            "details": "Created from the chat.",
        }
        board["columns"][0]["cardIds"].insert(0, card_id)

    def handle_request(_: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": json.dumps({
                                "response": "Created the task.",
                                "board": json.dumps(board),
                            })
                        }
                    }
                ]
            },
        )

    openrouter = OpenRouterClient(
        api_key="test-key",
        transport=httpx.MockTransport(handle_request),
    )
    with TestClient(
        create_app(tmp_path / "create.sqlite3", openrouter_client=openrouter)
    ) as test_client:
        response = test_client.post(
            "/api/ai/chat",
            json={"question": "Create an AI task."},
        )
        persisted = test_client.get("/api/board").json()

    assert response.status_code == 200
    assert response.json()["response"] == "Created the task."
    assert persisted["cards"][card_id]["title"] == "AI-created task"


def test_ai_chat_edits_and_moves_card(tmp_path: Path) -> None:
    app, _ = mock_ai_app(tmp_path, [])
    with TestClient(app) as test_client:
        original = test_client.get("/api/board").json()
        board = json.loads(json.dumps(original))
        card_id = board["columns"][0]["cardIds"][0]
        board["cards"][card_id]["title"] = "Edited by AI"
        board["columns"][0]["cardIds"].remove(card_id)
        board["columns"][1]["cardIds"].insert(0, card_id)

    def handle_request(_: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": json.dumps({
                                "response": "Edited and moved the card.",
                                "board": json.dumps(board),
                            })
                        }
                    }
                ]
            },
        )

    openrouter = OpenRouterClient(
        api_key="test-key",
        transport=httpx.MockTransport(handle_request),
    )
    with TestClient(
        create_app(tmp_path / "edit-move.sqlite3", openrouter_client=openrouter)
    ) as test_client:
        response = test_client.post(
            "/api/ai/chat",
            json={"question": "Edit and move the first card."},
        )
        persisted = test_client.get("/api/board").json()

    assert response.status_code == 200
    assert persisted["cards"][card_id]["title"] == "Edited by AI"
    assert card_id in persisted["columns"][1]["cardIds"]


def test_ai_chat_rejects_malformed_output_without_change(tmp_path: Path) -> None:
    def handle_request(_: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "choices": [
                    {"message": {"content": "not json"}},
                ]
            },
        )

    openrouter = OpenRouterClient(
        api_key="test-key",
        transport=httpx.MockTransport(handle_request),
    )
    with TestClient(
        create_app(tmp_path / "malformed.sqlite3", openrouter_client=openrouter)
    ) as test_client:
        original = test_client.get("/api/board").json()
        response = test_client.post(
            "/api/ai/chat",
            json={"question": "Make a change."},
        )
        persisted = test_client.get("/api/board").json()

    assert response.status_code == 422
    assert persisted == original


def test_ai_chat_rejects_invalid_board_without_partial_change(
    tmp_path: Path,
) -> None:
    def handle_request(_: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": json.dumps({
                                "response": "Invalid update.",
                                "board": json.dumps({
                                    "columns": [],
                                    "cards": {},
                                }),
                            })
                        }
                    }
                ]
            },
        )

    openrouter = OpenRouterClient(
        api_key="test-key",
        transport=httpx.MockTransport(handle_request),
    )
    with TestClient(
        create_app(tmp_path / "invalid-board.sqlite3", openrouter_client=openrouter)
    ) as test_client:
        original = test_client.get("/api/board").json()
        response = test_client.post(
            "/api/ai/chat",
            json={"question": "Remove all columns."},
        )
        persisted = test_client.get("/api/board").json()

    assert response.status_code == 422
    assert persisted == original


def test_ai_chat_rejects_history_over_the_limit(tmp_path: Path) -> None:
    app, calls = mock_ai_app(tmp_path, [])
    history = [{"role": "user", "content": "Hello"}] * 21
    with TestClient(app) as test_client:
        response = test_client.post(
            "/api/ai/chat",
            json={"question": "Hi", "history": history},
        )

    assert response.status_code == 422
    assert calls == []


def test_ai_chat_does_not_overwrite_concurrent_board_edits(tmp_path: Path) -> None:
    database_path = tmp_path / "conflict.sqlite3"

    def handle_request(_: httpx.Request) -> httpx.Response:
        concurrent = get_board(database_path)
        concurrent.columns[0].title = "Edited meanwhile"
        replace_board(concurrent, database_path)
        ai_board = get_board(database_path).model_dump()
        ai_board["columns"][0]["title"] = "Changed by AI"
        content = {"response": "Renamed.", "board": json.dumps(ai_board)}
        return httpx.Response(
            200,
            json={"choices": [{"message": {"content": json.dumps(content)}}]},
        )

    openrouter = OpenRouterClient(
        api_key="test-key",
        transport=httpx.MockTransport(handle_request),
    )
    with TestClient(
        create_app(database_path, openrouter_client=openrouter)
    ) as test_client:
        response = test_client.post("/api/ai/chat", json={"question": "Rename"})
        board = test_client.get("/api/board").json()

    assert response.status_code == 409
    assert "changed" in response.json()["detail"]
    assert board["columns"][0]["title"] == "Edited meanwhile"


def test_blank_column_title_is_rejected(client: TestClient) -> None:
    board = client.get("/api/board").json()
    board["columns"][0]["title"] = ""

    assert client.put("/api/board", json=board).status_code == 422
    assert client.get("/api/board").json()["columns"][0]["title"] == "Backlog"


def test_openrouter_error_message_is_reported(tmp_path: Path) -> None:
    def handle_request(_: httpx.Request) -> httpx.Response:
        return httpx.Response(
            404,
            json={"error": {"message": "This model is unavailable.", "code": 404}},
        )

    openrouter = OpenRouterClient(
        api_key="test-key",
        transport=httpx.MockTransport(handle_request),
    )
    with TestClient(
        create_app(tmp_path / "upstream.sqlite3", openrouter_client=openrouter)
    ) as test_client:
        response = test_client.post("/api/ai/test", json={"prompt": "2+2"})

    assert response.status_code == 502
    assert response.json()["detail"] == (
        "OpenRouter returned HTTP 404. This model is unavailable."
    )
    assert "test-key" not in response.text


def test_boards_of_different_users_can_share_ids(
    client: TestClient, database_path: Path
) -> None:
    with sqlite3.connect(database_path) as connection:
        connection.execute("PRAGMA foreign_keys = ON")
        connection.execute("INSERT INTO users (id, username) VALUES ('u2', 'u2')")
        board_id = connection.execute(
            "INSERT INTO boards (user_id) VALUES ('u2')"
        ).lastrowid
        connection.execute(
            "INSERT INTO columns (board_id, id, title, position) "
            "VALUES (?, 'col-backlog', 'Backlog', 0)",
            (board_id,),
        )
        connection.execute(
            "INSERT INTO cards (board_id, id, column_id, title, details, position) "
            "VALUES (?, 'card-1', 'col-backlog', 'Other user card', '', 0)",
            (board_id,),
        )

    assert client.get("/api/board").json()["cards"]["card-1"]["title"] != (
        "Other user card"
    )


def test_version_1_database_is_migrated_with_its_data(tmp_path: Path) -> None:
    database_path = tmp_path / "v1.sqlite3"
    initial = json.loads(INITIAL_BOARD_PATH.read_text(encoding="utf-8"))
    with sqlite3.connect(database_path) as connection:
        for statement in MIGRATIONS[0]:
            connection.execute(statement)
        connection.execute("INSERT INTO users VALUES ('mvp-user', 'user')")
        board_id = connection.execute(
            "INSERT INTO boards (user_id) VALUES ('mvp-user')"
        ).lastrowid
        for position, column in enumerate(initial["columns"]):
            connection.execute(
                "INSERT INTO columns VALUES (?, ?, ?, ?)",
                (column["id"], board_id, f"Old {column['title']}", position),
            )
            for card_position, card_id in enumerate(column["cardIds"]):
                card = initial["cards"][card_id]
                connection.execute(
                    "INSERT INTO cards VALUES (?, ?, ?, ?, ?)",
                    (card_id, column["id"], card["title"], card["details"],
                     card_position),
                )
        connection.execute("PRAGMA user_version = 1")

    initialize_database(database_path)
    board = get_board(database_path)

    assert [column.title for column in board.columns] == [
        f"Old {column['title']}" for column in initial["columns"]
    ]
    assert [column.cardIds for column in board.columns] == [
        column["cardIds"] for column in initial["columns"]
    ]
    with sqlite3.connect(database_path) as connection:
        assert connection.execute("PRAGMA user_version").fetchone()[0] == 2
