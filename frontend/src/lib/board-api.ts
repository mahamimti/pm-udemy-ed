import type { BoardData } from "@/lib/kanban";

export const MAX_CHAT_HISTORY = 20;

const requestError = async (response: Response, action: string) => {
  const body = await response.json().catch(() => null);
  const detail = typeof body?.detail === "string" ? ` ${body.detail}` : "";
  return new Error(`${action} failed (HTTP ${response.status}).${detail}`);
};

export const getBoard = async (): Promise<BoardData> => {
  const response = await fetch("/api/board");
  if (!response.ok) {
    throw await requestError(response, "Loading the board");
  }
  return response.json();
};

export const putBoard = async (board: BoardData): Promise<BoardData> => {
  const response = await fetch("/api/board", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(board),
  });
  if (!response.ok) {
    throw await requestError(response, "Saving the board");
  }
  return response.json();
};

export type AIChatMessage = {
  role: "user" | "assistant";
  content: string;
};

export type AIChatResult = {
  response: string;
  board: BoardData;
};

export const sendAIChat = async (
  question: string,
  history: AIChatMessage[]
): Promise<AIChatResult> => {
  const response = await fetch("/api/ai/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      question,
      history: history.slice(-MAX_CHAT_HISTORY),
    }),
  });
  if (!response.ok) {
    throw await requestError(response, "AI request");
  }
  return response.json();
};
