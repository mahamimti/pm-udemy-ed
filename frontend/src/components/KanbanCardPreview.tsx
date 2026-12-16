import type { Card } from "@/lib/kanban";

type KanbanCardPreviewProps = {
  card: Card;
};

export const KanbanCardPreview = ({ card }: KanbanCardPreviewProps) => (
  <article className="cursor-grabbing rounded-2xl border border-[var(--stroke)] bg-white p-3.5 shadow-[0_18px_32px_rgba(3,33,71,0.16)]">
    <h4 className="break-words font-display text-[15px] font-semibold leading-6 text-[var(--navy-dark)]">
      {card.title}
    </h4>
    <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-[var(--gray-text)]">
      {card.details}
    </p>
  </article>
);
