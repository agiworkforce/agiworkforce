'use client';

import { useEffect, useState } from 'react';
import { ArrowUp, Check, Pencil, X } from '@agiworkforce/icons';
import { LOCAL_CODE_COPY, type LocalQueuedMessage } from '../local-code';
import styles from './LocalQueuedMessages.module.css';

const GLYPH_SIZE = 14;

export interface LocalQueuedMessagesProps {
  queued: LocalQueuedMessage[];
  paused: boolean;
  onUpdate: (id: string, text: string) => void;
  onRemove: (id: string) => void;
  onSendNow: ((id: string) => void) | undefined;
  onEditingChange: (id: string, editing: boolean) => void;
}

function QueuedRow({
  item,
  onUpdate,
  onRemove,
  onSendNow,
  onEditingChange,
}: {
  item: LocalQueuedMessage;
  onUpdate: (id: string, text: string) => void;
  onRemove: (id: string) => void;
  onSendNow: ((id: string) => void) | undefined;
  onEditingChange: (id: string, editing: boolean) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(item.text);

  useEffect(() => {
    if (!editing) return;
    onEditingChange(item.id, true);
    return () => onEditingChange(item.id, false);
  }, [editing, item.id, onEditingChange]);

  return (
    <li className={styles['message']} data-editing={editing} data-testid="local-queued-message">
      {editing ? (
        <textarea
          className={styles['field']}
          value={draft}
          rows={2}
          aria-label={LOCAL_CODE_COPY.queuedMessage}
          onChange={(event) => setDraft(event.target.value)}
        />
      ) : (
        <p className={styles['text']}>{item.text}</p>
      )}
      <div className={styles['actions']}>
        <button
          type="button"
          className={styles['action']}
          disabled={editing || !onSendNow}
          onClick={() => onSendNow?.(item.id)}
        >
          <ArrowUp size={GLYPH_SIZE} aria-hidden="true" />
          {LOCAL_CODE_COPY.sendQueuedNow}
        </button>
        {editing ? (
          <button
            type="button"
            className={styles['action']}
            disabled={draft.trim() === '' && item.images.length === 0}
            onClick={() => {
              onUpdate(item.id, draft);
              setEditing(false);
            }}
          >
            <Check size={GLYPH_SIZE} aria-hidden="true" />
            {LOCAL_CODE_COPY.saveQueued}
          </button>
        ) : (
          <button
            type="button"
            className={styles['action']}
            onClick={() => {
              setDraft(item.text);
              setEditing(true);
            }}
          >
            <Pencil size={GLYPH_SIZE} aria-hidden="true" />
            {LOCAL_CODE_COPY.editQueued}
          </button>
        )}
        <button type="button" className={styles['action']} onClick={() => onRemove(item.id)}>
          <X size={GLYPH_SIZE} aria-hidden="true" />
          {LOCAL_CODE_COPY.removeQueued}
        </button>
      </div>
    </li>
  );
}

/** Follow-ups waiting for the next turn, each one still the reader's to change. */
export function LocalQueuedMessages({
  queued,
  paused,
  onUpdate,
  onRemove,
  onSendNow,
  onEditingChange,
}: LocalQueuedMessagesProps) {
  if (queued.length === 0) return null;

  return (
    <section
      className={styles['queue']}
      aria-label={LOCAL_CODE_COPY.queued(queued.length)}
      data-testid="local-queue"
    >
      <p className={styles['status']}>
        {paused
          ? `${LOCAL_CODE_COPY.queued(queued.length)}. ${LOCAL_CODE_COPY.queuePaused}`
          : LOCAL_CODE_COPY.queued(queued.length)}
      </p>
      <ul className={styles['list']}>
        {queued.map((item) => (
          <QueuedRow
            key={item.id}
            item={item}
            onUpdate={onUpdate}
            onRemove={onRemove}
            onSendNow={onSendNow}
            onEditingChange={onEditingChange}
          />
        ))}
      </ul>
    </section>
  );
}
