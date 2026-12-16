import type { BoardData } from "@/lib/kanban";

export const getBoard = async (): Promise<BoardData> => {
  const response = await fetch("/api/board");
  if (!response.ok) {
    throw new Error(`Loading the board failed (HTTP ${response.status}).`);
  }
  const board: BoardData = await response.json();
  return board;
};

export const putBoard = async (board: BoardData): Promise<BoardData> => {
  const response = await fetch("/api/board", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(board),
  });
  if (!response.ok) {
    throw new Error(`Saving the board failed (HTTP ${response.status}).`);
  }
  const savedBoard: BoardData = await response.json();
  return savedBoard;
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
  question: string
): Promise<AIChatResult> => {
  const response = await fetch("/api/ai/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question }),
  });
  if (!response.ok) {
    throw new Error(`AI request failed (HTTP ${response.status}).`);
  }
  return response.json();
};
