"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  pointerWithin,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { KanbanColumn } from "@/components/KanbanColumn";
import { KanbanCardPreview } from "@/components/KanbanCardPreview";
import { AIChatSidebar } from "@/components/AIChatSidebar";
import { getBoard, putBoard } from "@/lib/board-api";
import { createId, moveCard, type BoardData } from "@/lib/kanban";

type KanbanBoardProps = {
  onLogout: () => void;
};

export const KanbanBoard = ({ onLogout }: KanbanBoardProps) => {
  const [board, setBoard] = useState<BoardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [activeCardId, setActiveCardId] = useState<string | null>(null);
  // While the AI works on the board, edits are blocked so its update cannot
  // overwrite them.
  const [isAIBusy, setIsAIBusy] = useState(false);
  const boardRef = useRef<BoardData | null>(null);
  const persistedBoardRef = useRef<BoardData | null>(null);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const saveVersionRef = useRef(0);

  useEffect(() => {
    let isCurrent = true;

    getBoard()
      .then((loadedBoard) => {
        if (!isCurrent) return;
        boardRef.current = loadedBoard;
        persistedBoardRef.current = loadedBoard;
        setBoard(loadedBoard);
      })
      .catch((error: unknown) => {
        if (isCurrent) {
          setLoadError(
            error instanceof Error ? error.message : "Unable to load the board."
          );
        }
      })
      .finally(() => {
        if (isCurrent) setIsLoading(false);
      });

    return () => {
      isCurrent = false;
    };
  }, []);

  // Touch drags start after a short press so a swipe still scrolls the board.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 200, tolerance: 5 },
    })
  );

  const cardsById = useMemo(() => board?.cards ?? {}, [board?.cards]);

  const commitBoard = (update: (current: BoardData) => BoardData) => {
    const current = boardRef.current;
    if (!current || isAIBusy) return;

    const next = update(current);
    boardRef.current = next;
    setBoard(next);
    setSaveError(null);
    const version = ++saveVersionRef.current;
    setIsSaving(true);

    saveQueueRef.current = saveQueueRef.current.then(async () => {
      try {
        const savedBoard = await putBoard(next);
        persistedBoardRef.current = savedBoard;
        if (saveVersionRef.current === version) {
          boardRef.current = savedBoard;
          setBoard(savedBoard);
        }
      } catch (error: unknown) {
        if (saveVersionRef.current === version) {
          const persistedBoard = persistedBoardRef.current;
          if (persistedBoard) {
            boardRef.current = persistedBoard;
            setBoard(persistedBoard);
          }
          setSaveError(
            error instanceof Error ? error.message : "Unable to save the board."
          );
        }
      } finally {
        if (saveVersionRef.current === version) setIsSaving(false);
      }
    });
  };

  const handleDragStart = (event: DragStartEvent) => {
    setActiveCardId(event.active.id as string);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveCardId(null);

    if (!over || active.id === over.id) {
      return;
    }

    commitBoard((prev) => ({
      ...prev,
      columns: moveCard(prev.columns, active.id as string, over.id as string),
    }));
  };

  const handleRenameColumn = (columnId: string, title: string) => {
    commitBoard((prev) => ({
      ...prev,
      columns: prev.columns.map((column) =>
        column.id === columnId ? { ...column, title } : column
      ),
    }));
  };

  const handleAddCard = (columnId: string, title: string, details: string) => {
    const id = createId("card");
    commitBoard((prev) => ({
      ...prev,
      cards: {
        ...prev.cards,
        [id]: { id, title, details: details || "No details yet." },
      },
      columns: prev.columns.map((column) =>
        column.id === columnId
          ? { ...column, cardIds: [...column.cardIds, id] }
          : column
      ),
    }));
  };

  const handleEditCard = (cardId: string, title: string, details: string) => {
    commitBoard((prev) => ({
      ...prev,
      cards: { ...prev.cards, [cardId]: { id: cardId, title, details } },
    }));
  };

  const handleDeleteCard = (columnId: string, cardId: string) => {
    commitBoard((prev) => {
      return {
        ...prev,
        cards: Object.fromEntries(
          Object.entries(prev.cards).filter(([id]) => id !== cardId)
        ),
        columns: prev.columns.map((column) =>
          column.id === columnId
            ? {
                ...column,
                cardIds: column.cardIds.filter((id) => id !== cardId),
              }
            : column
        ),
      };
    });
  };

  const activeCard = activeCardId ? cardsById[activeCardId] : null;

  if (isLoading) {
    return (
      <main className="flex min-h-dvh items-center justify-center text-sm text-[var(--gray-text)]">
        Loading board...
      </main>
    );
  }

  if (loadError || !board) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
        <p role="alert" className="text-sm text-red-700">
          {loadError ?? "The board could not be loaded."}
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="rounded-full bg-[var(--secondary-purple)] px-5 py-3 text-sm font-semibold text-white"
        >
          Reload board
        </button>
      </main>
    );
  }

  return (
    <div className="relative overflow-x-clip">
      <div className="pointer-events-none absolute left-0 top-0 h-[420px] w-[420px] -translate-x-1/3 -translate-y-1/3 rounded-full bg-[radial-gradient(circle,_rgba(32,157,215,0.25)_0%,_rgba(32,157,215,0.05)_55%,_transparent_70%)]" />

      <main className="relative mx-auto flex min-h-dvh max-w-[1800px] flex-col gap-4 px-4 py-4 sm:gap-6 sm:px-6 sm:py-6">
        <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-3xl border border-[var(--stroke)] bg-white/80 px-5 py-4 shadow-[var(--shadow)] backdrop-blur sm:px-6">
          <div className="flex items-center gap-3">
            <span className="h-8 w-1.5 rounded-full bg-[var(--accent-yellow)]" />
            <h1 className="font-display text-2xl font-semibold text-[var(--navy-dark)] sm:text-3xl">
              Kanban Studio
            </h1>
          </div>
          <div className="flex items-center gap-4">
            {(saveError || isSaving) && (
              <p
                role={saveError ? "alert" : "status"}
                className={saveError ? "text-sm text-red-700" : "text-sm text-[var(--gray-text)]"}
              >
                {saveError ?? "Saving changes..."}
              </p>
            )}
            <button
              type="button"
              onClick={onLogout}
              className="rounded-full border border-[var(--stroke)] px-4 py-2 text-xs font-semibold uppercase tracking-wide text-[var(--gray-text)] transition hover:text-[var(--navy-dark)]"
            >
              Log out
            </button>
          </div>
        </header>

        <div className="grid gap-4 sm:gap-6 lg:items-start lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_340px]">
          <DndContext
            sensors={isAIBusy ? [] : sensors}
            collisionDetection={pointerWithin}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
          >
            <fieldset
              disabled={isAIBusy}
              aria-busy={isAIBusy}
              className="m-0 grid min-w-0 snap-x snap-mandatory auto-cols-[85%] grid-flow-col gap-3 overflow-x-auto border-0 p-0 pb-2 sm:auto-cols-[minmax(16rem,1fr)] sm:snap-none"
            >
              {board.columns.map((column) => (
                <KanbanColumn
                  key={column.id}
                  column={column}
                  cards={column.cardIds.map((cardId) => board.cards[cardId])}
                  onRename={handleRenameColumn}
                  onAddCard={handleAddCard}
                  onDeleteCard={handleDeleteCard}
                  onEditCard={handleEditCard}
                />
              ))}
            </fieldset>
            <DragOverlay>
              {activeCard ? (
                <div className="w-[16rem]">
                  <KanbanCardPreview card={activeCard} />
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>
          <AIChatSidebar
            onBusyChange={setIsAIBusy}
            waitForSaves={() => saveQueueRef.current}
            onBoardUpdate={(updatedBoard) => {
              saveVersionRef.current += 1;
              setIsSaving(false);
              boardRef.current = updatedBoard;
              persistedBoardRef.current = updatedBoard;
              setBoard(updatedBoard);
              setSaveError(null);
            }}
          />
        </div>
      </main>
    </div>
  );
};
