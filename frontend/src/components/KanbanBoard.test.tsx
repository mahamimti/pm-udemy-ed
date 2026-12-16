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

  it("renames a column once, when editing finishes", async () => {
    renderBoard();
    const column = await getFirstColumn();
    const input = within(column).getByLabelText("Column title");
    await userEvent.clear(input);
    await userEvent.type(input, "New Name");
    expect(putBoard).not.toHaveBeenCalled();

    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(putBoard).toHaveBeenCalledOnce());
    expect(vi.mocked(putBoard).mock.calls[0][0].columns[0].title).toBe(
      "New Name"
    );
    expect(within(column).getByLabelText("Column title")).toHaveValue(
      "New Name"
    );
  });

  it("restores a blank or cancelled column title without saving", async () => {
    renderBoard();
    const column = await getFirstColumn();
    const input = within(column).getByLabelText("Column title");

    await userEvent.clear(input);
    await userEvent.tab();
    expect(input).toHaveValue("Backlog");

    await userEvent.type(input, " changed");
    await userEvent.keyboard("{Escape}");
    expect(input).toHaveValue("Backlog");
    expect(putBoard).not.toHaveBeenCalled();
  });

  it("edits a card's title and details", async () => {
    renderBoard();
    const column = await getFirstColumn();
    await userEvent.click(
      within(column).getByRole("button", { name: "Edit Align roadmap themes" })
    );
    const title = within(column).getByLabelText("Card title");
    await userEvent.clear(title);
    await userEvent.type(title, "Edited title");
    const details = within(column).getByLabelText("Card details");
    await userEvent.clear(details);
    await userEvent.type(details, "Edited details");
    await userEvent.click(within(column).getByRole("button", { name: "Save" }));

    expect(within(column).getByText("Edited title")).toBeInTheDocument();
    expect(within(column).getByText("Edited details")).toBeInTheDocument();
    await waitFor(() => expect(putBoard).toHaveBeenCalledOnce());
    expect(vi.mocked(putBoard).mock.calls[0][0].cards["card-1"]).toEqual({
      id: "card-1",
      title: "Edited title",
      details: "Edited details",
    });
  });

  it("cancels a card edit without changes", async () => {
    renderBoard();
    const column = await getFirstColumn();
    await userEvent.click(
      within(column).getByRole("button", { name: "Edit Align roadmap themes" })
    );
    await userEvent.type(within(column).getByLabelText("Card title"), " x");
    await userEvent.click(within(column).getByRole("button", { name: "Cancel" }));

    expect(within(column).getByText("Align roadmap themes")).toBeInTheDocument();
    expect(putBoard).not.toHaveBeenCalled();
  });

  it("rolls back a card edit when saving fails", async () => {
    vi.mocked(putBoard).mockRejectedValueOnce(
      new Error("Saving the board failed (HTTP 503).")
    );
    renderBoard();
    const column = await getFirstColumn();
    await userEvent.click(
      within(column).getByRole("button", { name: "Edit Align roadmap themes" })
    );
    const title = within(column).getByLabelText("Card title");
    await userEvent.clear(title);
    await userEvent.type(title, "Lost edit");
    await userEvent.click(within(column).getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("HTTP 503");
    expect(within(column).getByText("Align roadmap themes")).toBeInTheDocument();
    expect(within(column).queryByText("Lost edit")).not.toBeInTheDocument();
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
    expect(sendAIChat).toHaveBeenLastCalledWith("Summarize the board", []);

    vi.mocked(sendAIChat).mockResolvedValueOnce({
      response: "Nothing else.",
      board: structuredClone(initialData),
    });
    await userEvent.type(screen.getByLabelText("Ask the AI"), "Anything else?");
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText("Nothing else.")).toBeInTheDocument();
    expect(sendAIChat).toHaveBeenLastCalledWith("Anything else?", [
      { role: "user", content: "Summarize the board" },
      { role: "assistant", content: "The board looks ready." },
    ]);
  });

  it("locks the board while the AI works and waits for pending saves", async () => {
    let resolveSave: (board: BoardData) => void = () => {};
    vi.mocked(putBoard).mockImplementationOnce(
      (board) =>
        new Promise((resolve) => {
          resolveSave = () => resolve(structuredClone(board));
        })
    );
    let resolveChat: () => void = () => {};
    vi.mocked(sendAIChat).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveChat = () =>
            resolve({ response: "Done.", board: structuredClone(initialData) });
        })
    );
    renderBoard();
    const column = await getFirstColumn();
    const input = within(column).getByLabelText("Column title");
    await userEvent.clear(input);
    await userEvent.type(input, "Renamed{Enter}");

    await userEvent.type(screen.getByLabelText("Ask the AI"), "Help");
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(
      within(column).getByRole("button", { name: /add a card/i })
    ).toBeDisabled();
    expect(sendAIChat).not.toHaveBeenCalled();

    await act(async () => resolveSave(structuredClone(initialData)));
    await waitFor(() => expect(sendAIChat).toHaveBeenCalledOnce());

    await act(async () => resolveChat());
    expect(await screen.findByText("Done.")).toBeInTheDocument();
    expect(
      within(column).getByRole("button", { name: /add a card/i })
    ).toBeEnabled();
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
