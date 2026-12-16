"use client";

import { useState, type FormEvent } from "react";
import {
  sendAIChat,
  type AIChatMessage,
  type AIChatResult,
} from "@/lib/board-api";

type AIChatSidebarProps = {
  onBoardUpdate: (board: AIChatResult["board"]) => void;
  onBusyChange: (isBusy: boolean) => void;
  waitForSaves: () => Promise<void>;
};

export const AIChatSidebar = ({
  onBoardUpdate,
  onBusyChange,
  waitForSaves,
}: AIChatSidebarProps) => {
  const [messages, setMessages] = useState<AIChatMessage[]>([]);
  const [question, setQuestion] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedQuestion = question.trim();
    if (!trimmedQuestion || isSending) return;

    setMessages((current) => [
      ...current,
      { role: "user", content: trimmedQuestion },
    ]);
    setQuestion("");
    setIsSending(true);
    onBusyChange(true);
    setError(null);

    try {
      // Pending board saves must reach the server before the AI reads it.
      await waitForSaves();
      const result = await sendAIChat(trimmedQuestion, messages);
      setMessages((current) => [
        ...current,
        { role: "assistant", content: result.response },
      ]);
      onBoardUpdate(result.board);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to send the AI request."
      );
    } finally {
      setIsSending(false);
      onBusyChange(false);
    }
  };

  return (
    <aside className="flex h-[28rem] flex-col rounded-3xl border border-[var(--stroke)] bg-white/85 p-5 shadow-[var(--shadow)] backdrop-blur lg:sticky lg:top-6 lg:h-[calc(100dvh-3rem)]">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.28em] text-[var(--primary-blue)]">
          AI Assistant
        </p>
        <h2 className="mt-2 font-display text-xl font-semibold text-[var(--navy-dark)]">
          Board chat
        </h2>
      </div>

      <div
        className="mt-4 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto"
        aria-label="Chat messages"
      >
        {messages.length === 0 ? (
          <p className="text-sm leading-6 text-[var(--gray-text)]">
            Ask to create, edit, or move cards.
          </p>
        ) : null}
        {messages.map((message, index) => (
          <div
            key={`${message.role}-${index}`}
            className={
              message.role === "user"
                ? "ml-6 whitespace-pre-wrap break-words rounded-2xl bg-[var(--primary-blue)] px-4 py-3 text-sm text-white"
                : "mr-6 whitespace-pre-wrap break-words rounded-2xl border border-[var(--stroke)] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--navy-dark)]"
            }
          >
            {message.content}
          </div>
        ))}
      </div>

      {isSending ? (
        <p role="status" className="mt-3 text-sm text-[var(--gray-text)]">
          Thinking...
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {error}
        </p>
      ) : null}

      <form className="mt-4 flex gap-2" onSubmit={handleSubmit}>
        <label className="sr-only" htmlFor="ai-chat-question">
          Ask the AI
        </label>
        <input
          id="ai-chat-question"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder="Ask about the board..."
          className="min-w-0 flex-1 rounded-xl border border-[var(--stroke)] bg-white px-3 py-2 text-sm text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
        />
        <button
          type="submit"
          disabled={isSending || !question.trim()}
          className="rounded-xl bg-[var(--secondary-purple)] px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          Send
        </button>
      </form>
    </aside>
  );
};
