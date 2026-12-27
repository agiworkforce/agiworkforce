'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { isImeComposingKey } from '@agiworkforce/ui/ime-composition';
import {
  ARTIFACT_TITLE_MAX_CHARS,
  normalizeArtifactTitle,
} from '@agiworkforce/unified-chat/answer-document';

export const RENAME_ARTIFACT_LABEL = 'Rename';

function ArtifactTitleInput({
  title,
  onRename,
  onDone,
}: {
  title: string;
  onRename: (title: string) => void;
  onDone: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(title);
  const settledRef = useRef(false);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const commit = () => {
    if (settledRef.current) return;
    settledRef.current = true;
    const next = normalizeArtifactTitle(draft);
    if (next && next !== title) onRename(next);
    onDone();
  };

  const cancel = () => {
    settledRef.current = true;
    onDone();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (isImeComposingKey(event.nativeEvent)) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      commit();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      cancel();
    }
  };

  return (
    <input
      ref={inputRef}
      value={draft}
      maxLength={ARTIFACT_TITLE_MAX_CHARS}
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={onKeyDown}
      onBlur={commit}
      aria-label="Artifact name"
      className="h-6 min-w-0 rounded-compact border border-[var(--chat-border-strong)] bg-background px-1.5 text-sm font-semibold leading-5 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      data-testid="artifact-title-input"
    />
  );
}

export function ArtifactTitleField({
  title,
  editing,
  canRename,
  onStartEditing,
  onRename,
  onDone,
}: {
  title: string;
  editing: boolean;
  canRename: boolean;
  onStartEditing: () => void;
  onRename: (title: string) => void;
  onDone: () => void;
}) {
  if (editing) return <ArtifactTitleInput title={title} onRename={onRename} onDone={onDone} />;

  if (!canRename) {
    return (
      <h2
        className="min-w-0 truncate text-sm font-semibold leading-5 text-foreground"
        title={title}
      >
        {title}
      </h2>
    );
  }

  return (
    <h2 className="flex min-w-0 flex-col">
      <button
        type="button"
        onClick={onStartEditing}
        className="min-h-5 min-w-0 truncate rounded-compact text-start text-sm font-semibold leading-5 text-foreground hover:bg-[var(--chat-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        title={`${title} (click to ${RENAME_ARTIFACT_LABEL.toLowerCase()})`}
        aria-label={`${title}. ${RENAME_ARTIFACT_LABEL}`}
        data-testid="artifact-title"
      >
        {title}
      </button>
    </h2>
  );
}
