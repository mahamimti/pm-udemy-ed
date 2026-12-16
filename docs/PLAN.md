# Project Management MVP Plan

## Status

- [x] User has reviewed and approved this plan.
- [x] Part 1 is complete.
- [x] Part 2 is complete.
- [x] Part 3 is complete.
- [x] Part 4 is complete.
- [x] Part 5 is complete.
- [x] Part 6 is complete.
- [x] Part 7 is complete.
- [x] Part 8 is complete.
- [x] Part 9 is complete.
- [x] Part 10 is complete.
- [ ] Part 11 is complete.

The plan is ordered so that each part has a working, tested checkpoint before
the next part begins.

## Global rules

- Keep the MVP simple and avoid extra features.
- Use the current Next.js frontend as the starting point.
- Use FastAPI, SQLite, uv, and Docker as specified in the root `AGENTS.md`.
- Use the existing project color scheme.
- Add focused tests for behavior introduced by each part.
- Aim for approximately 80% test coverage where it is meaningful; prioritize
  important behavior and edge cases over a percentage. Do not add tests solely
  to raise the number, and do not require coverage thresholds for trivial code.
- Run the smallest relevant test set first, then the complete relevant suite.
- Do not proceed to the next part until its success criteria pass.

## Part 1: Plan

Create the detailed implementation plan and describe the existing frontend
before making code changes.

### Checklist

- [x] Review the root `AGENTS.md`.
- [x] Review the existing high-level plan.
- [x] Inspect the frontend structure, components, data model, and test setup.
- [x] Enrich this document with detailed steps, tests, and success criteria.
- [x] Create `frontend/AGENTS.md` describing the existing frontend.
- [x] Get user approval of this plan.

### Tests

- No automated tests are required for planning documents.
- Verify that every project part has a checklist, tests, and success criteria.
- Verify that `frontend/AGENTS.md` accurately reflects the current frontend.

### Success criteria

- The plan is detailed enough to implement without inventing extra features.
- Each part has a clear stop point and approval or verification gate.
- The existing frontend behavior and conventions are documented.
- The user has approved the plan.

## Part 2: Scaffolding

Create the local Docker and backend foundation before integrating the frontend.

### Checklist

- [x] Add a root Dockerfile that builds and runs the application.
- [x] Add a `backend/` FastAPI application.
- [x] Use uv for Python dependency management.
- [x] Add a health endpoint that returns a simple success response.
- [x] Add a sample API endpoint used by the static hello-world page.
- [x] Add a static hello-world page served at `/`.
- [x] Configure FastAPI to serve the static page and API routes.
- [x] Add Mac, Windows, and Linux start/stop scripts in `scripts/`.
- [x] Document the required local commands in the root README.
- [x] Keep environment secrets out of source control.

### Tests

- Backend unit test for the health endpoint.
- Backend unit test for the sample API endpoint.
- Integration test that starts the app and requests `/`.
- Integration test that requests the sample API endpoint.
- Smoke test that the Docker container starts and serves both `/` and the API.
- Test start/stop behavior for each platform where the platform is available.

### Success criteria

- `docker build` succeeds.
- The container starts without manual setup beyond the documented command.
- `/` displays the static hello-world page.
- The page can call the sample API and display a successful response.
- The health endpoint responds successfully.
- Start and stop scripts work on their target platforms.

## Part 3: Add in Frontend

Replace the hello-world page with a statically built copy of the existing
Kanban frontend.

### Checklist

- [x] Configure Next.js to produce a static build.
- [x] Build the frontend into output that FastAPI can serve.
- [x] Update Docker build stages to build the frontend and copy its static files.
- [x] Serve the static frontend at `/`.
- [x] Preserve the existing five-column Kanban behavior.
- [x] Preserve drag-and-drop, column rename, add-card, and remove-card behavior.
- [x] Ensure static assets and client-side navigation load correctly.
- [x] Add or update frontend tests for the static build.

### Tests

- Unit tests for the existing Kanban data helpers.
- Component tests for rendering, rename, add, and remove behavior.
- Browser test for the board at `/`.
- Browser test for adding a card.
- Browser test for moving a card between columns.
- Integration test that requests the static frontend from FastAPI.
- Verify static asset responses and no client-side runtime errors.

### Success criteria

- The Docker container serves the demo Kanban at `/`.
- The board renders five columns and the initial cards.
- Rename, add, remove, and drag-and-drop behavior work in the browser.
- All frontend unit, component, and browser tests pass.
- The frontend is statically built and does not require a Next.js server.

## Part 4: Add in a Fake User Sign In Experience

Add a simple local sign-in gate using the fixed MVP credentials.

### Checklist

- [x] Add a sign-in page or sign-in dialog at `/`.
- [x] Accept only `user` and `password` for the MVP.
- [x] Show the Kanban board only after a successful sign-in.
- [x] Keep sign-in state for the browser tab session.
- [x] Add a log-out action that returns to sign-in.
- [x] Keep this clearly limited to a client-side fake sign-in for the MVP.
- [x] Add focused frontend tests for sign-in, rejection, logout, and session restoration.

### Tests

- Component test that the sign-in screen appears before authentication.
- Component test for valid credentials.
- Component test for invalid credentials and visible error feedback.
- Browser test for sign-in, board visibility, log-out, and return to sign-in.
- Browser test that refreshing within the session preserves sign-in.
- Verify that the session marker is tab-scoped and credentials are not stored.

### Success criteria

- A first visit shows sign-in rather than the Kanban.
- `user` / `password` signs in successfully.
- Other credentials are rejected with clear feedback.
- A signed-in user can log out.
- The signed-in state survives a refresh in the same tab and ends at log-out or tab close.
- Sign-in and log-out browser tests pass.

## Part 5: Database Modeling

Propose and approve the persistent data model before implementing backend
storage.

### Checklist

- [x] Define the JSON shape for the Kanban board.
- [x] Define the relationship between users and one board per user.
- [x] Define columns, cards, column order, card order, and card fields.
- [x] Save the proposed schema as JSON in `docs/`.
- [x] Document SQLite table and migration approach in `docs/`.
- [x] Explain how the MVP hardcoded user maps to future multiple users.
- [x] Document validation rules and error behavior.
- [x] Get user sign-off on the schema and storage approach.

### Validation

- Validate both JSON documents as well-formed JSON.
- Review the example against the schema's required fields and five-column rule.
- Ensure the documentation specifies invalid/missing fields, cross-reference
  validation, and one-board-per-user constraints for implementation tests.

### Success criteria

- The schema is saved as JSON and documented in `docs/`.
- The document explains SQLite initialization and future migration strategy.
- The model supports the existing frontend board shape.
- The model allows future multiple users while enforcing one board per user.
- The user has approved the schema before backend implementation starts.

## Part 6: Backend

Implement the backend API and SQLite persistence for a user's Kanban board.

### Checklist

- [x] Create the SQLite database automatically if it does not exist.
- [x] Implement the approved schema and indexes.
- [x] Create the initial board for the MVP user when needed.
- [x] Add an API route to read the current user's board.
- [x] Add an API route to atomically replace board columns and cards.
- [x] Support column rename, card add/edit/remove, reorder, and move through
  board replacement.
- [x] Validate request bodies and return clear API errors.
- [x] Scope MVP API routes to the seeded user and document that fake sign-in
  does not authenticate API requests.
- [x] Add backend unit tests and API integration tests.

### Tests

- Test database creation on a missing database.
- Test initial board creation for the MVP user.
- Test reading a board.
- Test renaming a column.
- Test adding and removing a card.
- Test reordering a card within a column.
- Test moving a card between columns.
- Test invalid IDs and malformed request bodies.
- Test that board routes reject client-selected user IDs and only address the
  seeded MVP user's board.
- Test database persistence across backend restarts.

### Success criteria

- A missing database is created automatically.
- The MVP user receives a valid initial board.
- All approved board operations work through API routes.
- Invalid input receives a clear error response.
- Board data persists across backend restarts.
- Backend unit and integration tests pass.

## Part 7: Frontend + Backend

Connect the frontend to the backend so the board persists.

### Checklist

- [x] Add a frontend API client for board reads and updates.
- [x] Load the current user's board after sign-in.
- [x] Replace demo-only state updates with API-backed updates.
- [x] Keep UI updates responsive while API calls complete.
- [x] Display clear errors when loading or saving fails.
- [x] Preserve the existing drag-and-drop, rename, add, and remove behavior.
- [x] Ensure log-out does not leave stale board state.
- [x] Add frontend and end-to-end tests with the backend.

### Tests

- Component test for board loading and loading feedback.
- Component test for successful board updates.
- Component test for API failures and visible error feedback.
- Browser test for sign-in, load, edit, log-out, sign-in, and persisted edits.
- API/volume integration check that persisted edits survive a Docker restart.
- Browser test for drag-and-drop persistence.
- Verify API request and response shapes against the backend contract.

### Success criteria

- The frontend loads the persisted board for the signed-in user.
- Board edits persist after refresh, log-out, and container restart.
- The UI reports failures without pretending a save succeeded.
- Existing Kanban interactions remain usable.
- Frontend and end-to-end tests pass against the real backend.

## Part 8: AI Connectivity

Add the smallest working OpenRouter integration and verify it independently.

### Checklist

- [x] Read `OPENROUTER_API_KEY` from the environment or root `.env` file.
- [x] Add the OpenRouter client to the backend.
- [x] Use `nvidia/nemotron-3.5-super-vl:free`. (On 2026-12-16 OpenRouter
  withdrew the free tier of the original model, `meta/muse-ember-1.1:free`, so
  the app switched to this free model.)
- [x] Add a backend endpoint for a `2+2` prompt.
- [x] Keep API keys out of logs and source control.
- [x] Add focused tests with a mocked OpenRouter response.
- [x] Run one live connectivity test; the free model returned `4` for `2+2`
  with HTTP 200 and zero inference cost.

### Tests

- Unit test for request construction and response parsing with a mock.
- Unit test that missing configuration returns a clear error.
- Unit test that API-key values are not exposed in responses or logs.
- Live `2+2` test that verifies a successful model response.
- Verify timeout and upstream-error handling.

### Success criteria

- The backend can call OpenRouter using `nvidia/nemotron-3.5-super-vl:free`.
- The `2+2` test returns a correct answer in a live run.
- Mocked tests pass without requiring network access.
- Configuration and upstream errors are clear and do not expose secrets.

## Part 9: AI Board Context and Structured Outputs

Send the user's board and conversation context to the AI and require a
structured response.

### Checklist

- [x] Add a backend chat route for a user's question.
- [x] Include the current board JSON in the AI request.
- [x] Include conversation history in the request.
- [x] Define a structured output containing a user response and optional board update.
- [x] Validate the structured response before applying it.
- [x] Apply a valid board update through the same backend logic used by the API.
- [x] Return the AI response and resulting board state to the frontend.
- [x] Keep conversation history scoped to the seeded MVP user.
- [x] Add tests for create, edit, move, and no-op AI requests.

### Tests

- Unit test that board JSON and conversation history are included in the prompt.
- Unit test for a valid structured response with no board update.
- Unit test for a valid response that creates one or more cards.
- Unit test for editing card fields.
- Unit test for moving one or more cards.
- Test malformed structured output and invalid board updates.
- Test that an invalid update does not partially change the board.
- Test that conversation history remains scoped to the current user.
- Test API integration from question to persisted board update.

### Success criteria

- The AI receives the current board and conversation history.
- The AI response conforms to the documented structured output.
- Valid updates create, edit, or move cards as requested.
- Invalid updates are rejected without partial persistence.
- The response and resulting board state are returned to the frontend.
- Structured-output tests pass with mocks and the free model has returned a
  valid live chat response.

## Part 10: AI Chat Sidebar

Add the complete AI chat experience to the UI and refresh the board after AI
updates.

### Checklist

- [x] Add a responsive sidebar to the Kanban page.
- [x] Add chat message display and a message composer.
- [x] Show loading and error states for AI requests.
- [x] Send the current user's question and receive the structured response.
- [x] Display the AI's response in the conversation.
- [x] Refresh the board automatically when the AI returns a board update.
- [x] Keep the existing board interactions usable alongside chat.
- [x] Use the project color scheme and existing visual language.
- [x] Add component and browser tests for the complete chat flow.

### Tests

- Component test for rendering chat messages and sending a question.
- Component test for loading and error states.
- Browser test for a chat question with no board update.
- Browser test for a chat request that creates or edits cards.
- Browser test for a chat request that moves cards.
- Browser test that the board refreshes automatically after an AI update.
- Browser test for a failed AI request without corrupting the board.
- Verify responsive behavior on desktop and narrow layouts.

### Success criteria

- The sidebar supports a complete chat conversation.
- The user can ask the AI to create, edit, or move cards.
- The AI response appears in chat.
- A valid AI board update appears automatically without a manual refresh.
- Failed requests are visible and do not corrupt the board.
- The chat and Kanban remain usable on supported screen sizes.
- Frontend, backend, and browser test suites pass with mocked AI responses.
- The free model's live connectivity and structured chat tests succeed.

## Part 11: Manual Card Editing

Let the user edit a card's title and details directly on the board, as the
business requirements state. Today cards can only be edited through AI chat.

### Checklist

- [ ] Add an edit action to each card that opens title and details inputs in place.
- [ ] Save edits through the existing board replacement API.
- [ ] Allow cancelling an edit without changing the card.
- [ ] Reject an empty title, matching the add-card form.
- [ ] Keep drag and drop disabled for a card while it is being edited.
- [ ] Update `frontend/AGENTS.md` to describe card editing.

### Tests

- Component test for editing and saving a card title and details.
- Component test for cancelling an edit.
- Component test that a failed save rolls back the edit and shows an error.
- Browser test that an edited card persists after refresh.

### Success criteria

- A user can edit any card's title and details without the AI.
- Edits persist after refresh and container restart.
- Existing drag-and-drop, rename, add, remove, and chat behavior still works.
- Frontend unit and browser test suites pass.

## Final release checklist

- [ ] Root `AGENTS.md` requirements remain satisfied.
- [ ] Docker build and startup succeed from a clean checkout.
- [ ] Sign-in, log-out, Kanban persistence, and AI chat work end to end.
- [ ] Unit, integration, and browser test suites pass.
- [ ] The README contains only the essential local commands.
- [ ] `.env` and other secrets are not committed.
- [ ] The database is created automatically and persists local data.
- [ ] The final UI uses the approved project color scheme.
