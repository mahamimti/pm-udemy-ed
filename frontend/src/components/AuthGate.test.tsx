import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, vi } from "vitest";
import { getBoard, putBoard } from "@/lib/board-api";
import { AuthGate } from "@/components/AuthGate";
import { initialData } from "@/lib/kanban";

vi.mock("@/lib/board-api", () => ({
  getBoard: vi.fn(),
  putBoard: vi.fn(),
}));

describe("AuthGate", () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.mocked(getBoard)
      .mockReset()
      .mockResolvedValue(structuredClone(initialData));
    vi.mocked(putBoard)
      .mockReset()
      .mockImplementation(async (board) => structuredClone(board));
  });

  it("shows sign-in before the board", async () => {
    render(<AuthGate />);

    expect(
      await screen.findByRole("heading", { name: "Sign in to Kanban Studio" })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Kanban Studio" })
    ).not.toBeInTheDocument();
  });

  it("rejects invalid credentials without opening the board", async () => {
    const user = userEvent.setup();
    render(<AuthGate />);

    await user.type(await screen.findByLabelText("Username"), "someone");
    await user.type(screen.getByLabelText("Password"), "incorrect");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Invalid username or password."
    );
    expect(sessionStorage.getItem("kanban-studio-authenticated")).toBeNull();
    expect(
      screen.queryByRole("heading", { name: "Kanban Studio" })
    ).not.toBeInTheDocument();
  });

  it("signs in, restores the tab session, and logs out", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<AuthGate />);

    await user.type(await screen.findByLabelText("Username"), "user");
    await user.type(screen.getByLabelText("Password"), "password");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(
      await screen.findByRole("heading", { name: "Kanban Studio" })
    ).toBeInTheDocument();
    expect(sessionStorage.getItem("kanban-studio-authenticated")).toBe("true");
    expect(sessionStorage.length).toBe(1);

    unmount();
    render(<AuthGate />);
    expect(
      await screen.findByRole("heading", { name: "Kanban Studio" })
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Log out" }));
    expect(
      await screen.findByRole("heading", { name: "Sign in to Kanban Studio" })
    ).toBeInTheDocument();
    expect(sessionStorage.getItem("kanban-studio-authenticated")).toBeNull();
  });
});
