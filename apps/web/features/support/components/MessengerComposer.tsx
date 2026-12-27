'use client';

import {
  forwardRef,
  useCallback,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { ArrowUp } from 'lucide-react';
import { SUPPORT_CUSTOMER_MESSAGE_MAX_CHARS } from '@agiworkforce/cloud-contracts/support';
import { isImeComposingKey } from '@agiworkforce/ui/ime-composition';
import styles from './Messenger.module.css';

/** Characters left at which the composer starts showing the count. */
const COUNT_VISIBLE_FROM = 400;

export interface MessengerComposerHandle {
  focus: () => void;
}

export const MessengerComposer = forwardRef<
  MessengerComposerHandle,
  {
    onSend: (body: string) => void;
    placeholder: string;
    toolbar: ReactNode;
    draftKey: string;
  }
>(function MessengerComposer({ onSend, placeholder, toolbar, draftKey }, ref) {
  const inputId = useId();
  const countId = useId();
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const [value, setValue] = useState(() => readDraft(draftKey));

  useImperativeHandle(ref, () => ({
    focus: () => {
      inputRef.current?.focus();
    },
  }));

  useLayoutEffect(() => {
    const node = inputRef.current;
    if (!node) return;
    node.style.height = 'auto';
    node.style.height = `${String(node.scrollHeight)}px`;
  }, [value]);

  const update = useCallback(
    (next: string) => {
      setValue(next);
      writeDraft(draftKey, next);
    },
    [draftKey],
  );

  const submit = (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    const trimmed = value.trim();
    if (!trimmed) return;
    update('');
    onSend(trimmed);
    inputRef.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !isImeComposingKey(event.nativeEvent)) {
      event.preventDefault();
      submit();
    }
  };

  const remaining = SUPPORT_CUSTOMER_MESSAGE_MAX_CHARS - value.length;

  return (
    <form className={styles['composer']} onSubmit={submit}>
      <div className={styles['composerBox']}>
        <label className="sr-only" htmlFor={inputId}>
          Message support
        </label>
        <textarea
          ref={inputRef}
          id={inputId}
          className={`${styles['composerInput']} chat-quiet-field`}
          rows={1}
          maxLength={SUPPORT_CUSTOMER_MESSAGE_MAX_CHARS}
          placeholder={placeholder}
          value={value}
          enterKeyHint="send"
          aria-describedby={remaining <= COUNT_VISIBLE_FROM ? countId : undefined}
          onChange={(event) => {
            update(event.target.value);
          }}
          onKeyDown={onKeyDown}
        />
        <button
          type="submit"
          className={styles['send']}
          disabled={value.trim().length === 0}
          aria-label="Send message"
        >
          <ArrowUp aria-hidden="true" />
        </button>
      </div>
      {toolbar || remaining <= COUNT_VISIBLE_FROM ? (
        <div className={styles['composerBar']}>
          {toolbar}
          {remaining <= COUNT_VISIBLE_FROM ? (
            <span id={countId}>{`${String(remaining)} characters left`}</span>
          ) : null}
        </div>
      ) : null}
    </form>
  );
});

const DRAFT_PREFIX = 'agi.support.draft.';

function readDraft(key: string): string {
  try {
    return window.sessionStorage.getItem(DRAFT_PREFIX + key) ?? '';
  } catch {
    return '';
  }
}

function writeDraft(key: string, value: string): void {
  try {
    if (value) window.sessionStorage.setItem(DRAFT_PREFIX + key, value);
    else window.sessionStorage.removeItem(DRAFT_PREFIX + key);
  } catch {
    // An unsaved draft is lost on reload; sending still works.
  }
}
