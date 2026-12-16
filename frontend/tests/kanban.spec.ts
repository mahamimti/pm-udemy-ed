import { expect, test } from "@playwright/test";
import { initialData } from "../src/lib/kanban";

const signIn = async (page: import("@playwright/test").Page) => {
  await page.getByLabel("Username").fill("user");
  await page.getByLabel("Password").fill("password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Kanban Studio" })).toBeVisible();
};

test.beforeEach(async ({ request }) => {
  const response = await request.put("/api/board", { data: initialData });
  expect(response.ok()).toBeTruthy();
});

test.afterEach(async ({ request }) => {
  const response = await request.put("/api/board", { data: initialData });
  expect(response.ok()).toBeTruthy();
});

test("signs in, persists for the tab, and logs out", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Sign in to Kanban Studio" })
  ).toBeVisible();
  await page.getByLabel("Username").fill("user");
  await page.getByLabel("Password").fill("wrong");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByText("Invalid username or password.", { exact: true })
  ).toBeVisible();

  await page.getByLabel("Password").fill("password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Kanban Studio" })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: "Kanban Studio" })).toBeVisible();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(
    page.getByRole("heading", { name: "Sign in to Kanban Studio" })
  ).toBeVisible();
});

test("loads the kanban board", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await expect(page.getByRole("heading", { name: "Kanban Studio" })).toBeVisible();
  await expect(page.locator('[data-testid^="column-"]')).toHaveCount(5);
});

test("saves a renamed column and restores it after refresh", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await signIn(page);
  const firstColumn = page.locator('[data-testid^="column-"]').first();
  await firstColumn.getByLabel("Column title").fill("Ready");
  await firstColumn.getByLabel("Column title").press("Enter");

  await expect
    .poll(async () => {
      const response = await request.get("/api/board");
      const board = await response.json();
      return board.columns[0].title;
    })
    .toBe("Ready");

  await page.getByRole("button", { name: "Log out" }).click();
  await signIn(page);
  await expect(page.locator('[data-testid^="column-"]').first().getByLabel("Column title"))
    .toHaveValue("Ready");

  await page.reload();
  await expect(page.locator('[data-testid^="column-"]').first().getByLabel("Column title"))
    .toHaveValue("Ready");
});

test("adds a card to a column", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const firstColumn = page.locator('[data-testid^="column-"]').first();
  await firstColumn.getByRole("button", { name: /add a card/i }).click();
  await firstColumn.getByPlaceholder("Card title").fill("Playwright card");
  await firstColumn.getByPlaceholder("Details").fill("Added via e2e.");
  const saveResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/board") &&
      response.request().method() === "PUT"
  );
  await firstColumn.getByRole("button", { name: /add card/i }).click();
  await saveResponse;
  await expect(firstColumn.getByText("Playwright card")).toBeVisible();

  await page.reload();
  await expect(page.getByText("Playwright card")).toBeVisible();
});

test("moves a card between columns", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const card = page.getByTestId("card-card-1");
  const targetColumn = page.getByTestId("column-col-progress");
  const cardBox = await card.boundingBox();
  const columnBox = await targetColumn.boundingBox();
  if (!cardBox || !columnBox) {
    throw new Error("Unable to resolve drag coordinates.");
  }

  await page.mouse.move(
    cardBox.x + cardBox.width / 2,
    cardBox.y + cardBox.height / 2
  );
  await page.mouse.down();
  await page.mouse.move(
    columnBox.x + columnBox.width / 2,
    columnBox.y + 120,
    { steps: 12 }
  );
  const saveResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/board") &&
      response.request().method() === "PUT"
  );
  await page.mouse.up();
  await saveResponse;
  await page.reload();
  await expect(targetColumn.getByTestId("card-card-1")).toBeVisible();
});

test("chat displays a response and refreshes an AI board update", async ({
  page,
}) => {
  await page.route("**/api/ai/chat", async (route) => {
    const boardResponse = structuredClone(initialData);
    const cardId = boardResponse.columns[0].cardIds.shift();
    if (cardId) boardResponse.columns[1].cardIds.unshift(cardId);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        response: "Moved the first card.",
        board: boardResponse,
      }),
    });
  });

  await page.goto("/");
  await signIn(page);
  await page.getByLabel("Ask the AI").fill("Move the first card");
  await page.getByRole("button", { name: "Send" }).click();

  await expect(page.getByText("Moved the first card.")).toBeVisible();
  await expect(page.getByTestId("card-card-1")).toBeVisible();
});

test("moves a card into an empty column", async ({ page, request }) => {
  const board = structuredClone(initialData);
  const discovery = board.columns.find((column) => column.id === "col-discovery")!;
  const progress = board.columns.find((column) => column.id === "col-progress")!;
  progress.cardIds.push(...discovery.cardIds);
  discovery.cardIds = [];
  expect((await request.put("/api/board", { data: board })).ok()).toBeTruthy();

  await page.goto("/");
  await signIn(page);
  const card = page.getByTestId("card-card-4");
  const targetColumn = page.getByTestId("column-col-discovery");
  await targetColumn.scrollIntoViewIfNeeded();
  const cardBox = await card.boundingBox();
  const columnBox = await targetColumn.boundingBox();
  if (!cardBox || !columnBox) {
    throw new Error("Unable to resolve drag coordinates.");
  }

  await page.mouse.move(
    cardBox.x + cardBox.width / 2,
    cardBox.y + cardBox.height / 2
  );
  await page.mouse.down();
  await page.mouse.move(
    columnBox.x + columnBox.width / 2,
    columnBox.y + columnBox.height / 2,
    { steps: 12 }
  );
  await page.mouse.up();
  await expect(targetColumn.getByTestId("card-card-4")).toBeVisible();
  await page.reload();
  await expect(targetColumn.getByTestId("card-card-4")).toBeVisible();
});

test("edits a card and keeps the edit after refresh", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const card = page.getByTestId("card-card-1");
  await card.getByRole("button", { name: "Edit Align roadmap themes" }).click();
  await card.getByLabel("Card title").fill("Roadmap themes agreed");
  await card.getByLabel("Card details").fill("Signed off by the team.");
  const saveResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/board") &&
      response.request().method() === "PUT"
  );
  await card.getByRole("button", { name: "Save" }).click();
  await saveResponse;

  await page.reload();
  await expect(page.getByTestId("card-card-1")).toContainText(
    "Roadmap themes agreed"
  );
  await expect(page.getByTestId("card-card-1")).toContainText(
    "Signed off by the team."
  );
});

test("fits a phone screen with the board scrolling sideways", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await signIn(page);

  const pageOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth
  );
  expect(pageOverflow).toBe(0);

  const lastColumn = page.locator('[data-testid^="column-"]').last();
  await expect(lastColumn).not.toBeInViewport();
  await lastColumn.scrollIntoViewIfNeeded();
  await expect(lastColumn).toBeInViewport();
  await expect(page.getByLabel("Ask the AI")).toBeAttached();
});
