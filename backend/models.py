from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator


class Card(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1)
    title: str = Field(min_length=1)
    details: str


class Column(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1)
    title: str = Field(min_length=1)
    cardIds: list[str]


class BoardData(BaseModel):
    model_config = ConfigDict(extra="forbid")

    columns: list[Column] = Field(min_length=5, max_length=5)
    cards: dict[str, Card]

    @model_validator(mode="after")
    def validate_card_references(self) -> Self:
        column_ids = [column.id for column in self.columns]
        if len(column_ids) != len(set(column_ids)):
            raise ValueError("Column IDs must be unique.")

        card_ids = [
            card_id
            for column in self.columns
            for card_id in column.cardIds
        ]
        if len(card_ids) != len(set(card_ids)):
            raise ValueError("A card can appear in only one column.")
        if set(card_ids) != set(self.cards):
            raise ValueError("Column card IDs must match the cards object keys.")
        if any(card_id != card.id for card_id, card in self.cards.items()):
            raise ValueError("Each cards object key must match its card ID.")

        return self


MAX_CHAT_HISTORY = 20


class ChatMessage(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: Literal["user", "assistant"]
    content: str = Field(min_length=1)


class AIChatRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question: str = Field(min_length=1)
    history: list[ChatMessage] = Field(default=[], max_length=MAX_CHAT_HISTORY)


class AIChatResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    response: str = Field(min_length=1)
    board: str | None = None
