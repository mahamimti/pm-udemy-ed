import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, vi } from "vitest";
import { getBoard, putBoard, sendAIChat } from "@/lib/board-api";
import { KanbanBoard } from "@/components/KanbanBoard";
import { initialData, type BoardData } from "@/lib/kanban";

vi.mock("@/lib/board-api", () => ({
  getBoard: vi.fn(),
  putBoard: vi.fn(),
  sendAIChat: vi.fn(),
}));

const getFirstColumn = async () =>
  (await screen.findAllByTestId(/column-/i))[0];

describe("KanbanBoard", () => {
  beforeEach(() => {
    vi.mocked(getBoard)
      .mockReset()
      .mockResolvedValue(structuredClone(initialData));
    vi.mocked(putBoard)
      .mockReset()
      .mockImplementation(async (board) => structuredClone(board));
    vi.mocked(sendAIChat).mockReset();
  });

  const renderBoard = () => render(<KanbanBoard onLogout={() => {}} />);

  it("loads and renders the persisted board", async () => {
    renderBoard();
    expect(await screen.findAllByTestId(/column-/i)).toHaveLength(5);
    expect(getBoard).toHaveBeenCalledOnce();
  });

  it("renames a column", async () => {
    renderBoard();
    const column = await getFirstColumn();
    const input = within(column).getByLabelText("Column title");
    await userEvent.clear(input);
    await userEvent.type(input, "New Name");
    expect(input).toHaveValue("New Name");
    await waitFor(() => expect(putBoard).toHaveBeenCalled());
  });

  it("adds and removes a card", async () => {
    renderBoard();
    const column = await getFirstColumn();
    const addButton = within(column).getByRole("button", {
      name: /add a card/i,
    });
    await userEvent.click(addButton);

    const titleInput = within(column).getByPlaceholderText(/card title/i);
    await userEvent.type(titleInput, "New card");
    const detailsInput = within(column).getByPlaceholderText(/details/i);
    await userEvent.type(detailsInput, "Notes");

    await userEvent.click(within(column).getByRole("button", { name: /add card/i }));

    expect(within(column).getByText("New card")).toBeInTheDocument();

    const deleteButton = within(column).getByRole("button", {
      name: /delete new card/i,
    });
    await userEvent.click(deleteButton);

    expect(within(column).queryByText("New card")).not.toBeInTheDocument();
    await waitFor(() => expect(putBoard).toHaveBeenCalled());
  });

  it("shows loading feedback while the board request is pending", async () => {
    let resolveBoard: (board: BoardData) => void = () => {};
    vi.mocked(getBoard).mockReturnValueOnce(
      new Promise((resolve) => {
        resolveBoard = resolve;
      })
    );
    renderBoard();

    expect(screen.getByText("Loading board...")).toBeInTheDocument();

    await act(async () => resolveBoard(structuredClone(initialData)));
    expect(await screen.findAllByTestId(/column-/i)).toHaveLength(5);
  });

  it("rolls back optimistic changes and shows a save error", async () => {
    vi.mocked(putBoard).mockRejectedValueOnce(
      new Error("Saving the board failed (HTTP 503).")
    );
    renderBoard();
    const column = await getFirstColumn();
    await userEvent.click(
      within(column).getByRole("button", { name: /add a card/i })
    );
    await userEvent.type(
      within(column).getByPlaceholderText("Card title"),
      "Unsaved card"
    );
    await userEvent.click(
      within(column).getByRole("button", { name: /add card/i })
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Saving the board failed (HTTP 503)."
    );
    expect(screen.queryByText("Unsaved card")).not.toBeInTheDocument();
  });

  it("shows a clear error if the board cannot be loaded", async () => {
    vi.mocked(getBoard).mockRejectedValueOnce(
      new Error("Loading the board failed (HTTP 500).")
    );
    renderBoard();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Loading the board failed (HTTP 500)."
    );
  });

  it("sends a chat question and displays the response", async () => {
    vi.mocked(sendAIChat).mockResolvedValueOnce({
      response: "The board looks ready.",
      board: structuredClone(initialData),
    });
    renderBoard();
    await getFirstColumn();

    await userEvent.type(
      screen.getByLabelText("Ask the AI"),
      "Summarize the board"
    );
    await userEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(await screen.findByText("Summarize the board")).toBeInTheDocument();
    expect(
      await screen.findByText("The board looks ready.")
    ).toBeInTheDocument();
  });

  it("refreshes the board from a chat response", async () => {
    const updatedBoard = structuredClone(initialData);
    updatedBoard.columns[1].cardIds.push(updatedBoard.columns[0].cardIds.shift()!);
    vi.mocked(sendAIChat).mockResolvedValueOnce({
      response: "Moved the card.",
      board: updatedBoard,
    });
    renderBoard();
    await getFirstColumn();

    await userEvent.type(
      screen.getByLabelText("Ask the AI"),
      "Move the first card"
    );
    await userEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(await screen.findByText("Moved the card.")).toBeInTheDocument();
    const movedCardId =
      updatedBoard.columns[1].cardIds[
        updatedBoard.columns[1].cardIds.length - 1
      ];
    expect(
      screen.getByTestId(`card-${movedCardId}`)
    ).toBeInTheDocument();
  });

  it("shows chat loading and error states", async () => {
    let rejectChat: (error: Error) => void = () => {};
    vi.mocked(sendAIChat).mockReturnValueOnce(
      new Promise((_, reject) => {
        rejectChat = reject;
      })
    );
    renderBoard();
    await getFirstColumn();

    await userEvent.type(screen.getByLabelText("Ask the AI"), "Test request");
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(screen.getByText("Thinking...")).toBeInTheDocument();

    await act(async () => rejectChat(new Error("AI request failed (HTTP 503).")));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "AI request failed (HTTP 503)."
    );
  });
});
