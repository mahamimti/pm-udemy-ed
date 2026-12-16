from contextlib import asynccontextmanager
from pathlib import Path
from collections.abc import AsyncIterator
import json

from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, ValidationError

from database import DATABASE_PATH, get_board, initialize_database, replace_board
from models import AIChatRequest, AIChatResponse, BoardData
from openrouter import (
    OpenRouterClient,
    OpenRouterConfigurationError,
    OpenRouterTimeoutError,
    OpenRouterUpstreamError,
)


class AIConnectivityRequest(BaseModel):
    prompt: str = Field(default="2+2", min_length=1)


def create_app(
    database_path: Path = DATABASE_PATH,
    openrouter_client: OpenRouterClient | None = None,
) -> FastAPI:
    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        initialize_database(database_path)
        yield

    application = FastAPI(title="Project Management MVP", lifespan=lifespan)
    ai_client = openrouter_client or OpenRouterClient()
    conversation_history: dict[str, list[dict[str, str]]] = {}
    static_dir = Path(__file__).parent / "static"

    @application.get("/api/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    @application.get("/api/hello")
    def hello() -> dict[str, str]:
        return {"message": "Hello from the FastAPI backend"}

    @application.get("/api/board", response_model=BoardData)
    def read_board() -> BoardData:
        return get_board(database_path)

    @application.put("/api/board", response_model=BoardData)
    def write_board(board: BoardData) -> BoardData:
        try:
            replace_board(board, database_path)
        except ValueError as error:
            raise HTTPException(status_code=422, detail=str(error)) from error
        return board

    @application.post("/api/ai/test")
    def test_ai(request: AIConnectivityRequest | None = None) -> dict[str, str]:
        prompt = request.prompt if request else "2+2"
        try:
            response = ai_client.chat(prompt)
        except OpenRouterConfigurationError as error:
            raise HTTPException(status_code=503, detail=str(error)) from error
        except OpenRouterTimeoutError as error:
            raise HTTPException(status_code=504, detail=str(error)) from error
        except OpenRouterUpstreamError as error:
            raise HTTPException(status_code=502, detail=str(error)) from error
        return {"response": response}

    @application.post("/api/ai/chat")
    def chat(request: AIChatRequest) -> dict:
        board = get_board(database_path)
        history = conversation_history.setdefault("mvp-user", [])
        system_prompt = (
            "You are a Kanban board assistant. Return only a JSON object with "
            '"response" and "board". Board must be null for no change, or a '
            "string containing the complete resulting board JSON with the "
            "same five fixed column IDs and column order. Create, edit, "
            "remove, reorder, or move cards only by returning the complete "
            "board JSON string."
        )
        messages = [
            {
                "role": "system",
                "content": (
                    f"{system_prompt}\n\nCurrent board:\n"
                    f"{board.model_dump_json()}"
                ),
            },
            *history,
            {"role": "user", "content": request.question},
        ]
        response_format = {
            "type": "json_schema",
            "json_schema": {
                "name": "kanban_ai_response",
                "strict": True,
                "schema": {
                    "type": "object",
                    "additionalProperties": False,
                    "required": ["response", "board"],
                    "properties": {
                        "response": {"type": "string", "minLength": 1},
                        "board": {
                            "anyOf": [
                                {"type": "string"},
                                {"type": "null"},
                            ]
                        },
                    },
                },
            },
        }

        try:
            raw_response = ai_client.chat(
                messages,
                response_format=response_format,
            )
        except OpenRouterConfigurationError as error:
            raise HTTPException(status_code=503, detail=str(error)) from error
        except OpenRouterTimeoutError as error:
            raise HTTPException(status_code=504, detail=str(error)) from error
        except OpenRouterUpstreamError as error:
            raise HTTPException(status_code=502, detail=str(error)) from error

        try:
            parsed = AIChatResponse.model_validate_json(
                raw_response
                .strip()
                .removeprefix("```json")
                .removesuffix("```")
                .strip()
            )
        except (ValidationError, json.JSONDecodeError, ValueError) as error:
            raise HTTPException(
                status_code=422,
                detail="The AI returned malformed structured output.",
            ) from error

        resulting_board = board
        if parsed.board is not None:
            try:
                updated_board = BoardData.model_validate_json(parsed.board)
            except (ValidationError, json.JSONDecodeError, ValueError) as error:
                raise HTTPException(
                    status_code=422,
                    detail="The AI returned an invalid board update.",
                ) from error
            try:
                replace_board(updated_board, database_path)
            except (ValueError, LookupError) as error:
                raise HTTPException(status_code=422, detail=str(error)) from error
            resulting_board = updated_board

        history.append({"role": "user", "content": request.question})
        history.append({"role": "assistant", "content": parsed.response})
        return {
            "response": parsed.response,
            "board": resulting_board.model_dump(),
        }

    application.mount("/", StaticFiles(directory=static_dir, html=True), name="static")
    return application


app = create_app()
