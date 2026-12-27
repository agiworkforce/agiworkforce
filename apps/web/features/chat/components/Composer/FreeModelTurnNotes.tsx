'use client';

import type { FreeModelTurnNote } from '../../lib/free-model-turn-notes';

export function FreeModelTurnNotes({ notes }: { notes: readonly FreeModelTurnNote[] }) {
  if (notes.length === 0) return null;
  return (
    <div
      role="status"
      data-testid="free-model-turn-notes"
      className="mb-2 px-4 text-[13px] leading-5 text-muted-foreground"
    >
      <ul className="space-y-0.5">
        {notes.map((note) => (
          <li key={note.id} data-testid={`free-model-turn-note-${note.id}`}>
            {note.text}
          </li>
        ))}
      </ul>
    </div>
  );
}
