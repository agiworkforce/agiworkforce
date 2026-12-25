'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ArrowUp, BatteryFull, Wifi } from 'lucide-react';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { AgiMark } from '@shared/components/agi/AgiMark';
import { CHAT_ROOT_HREF } from '@/features/marketing/components/system/nav';
import { Window } from '@/features/site/components/Window';
import styles from './mac-desk.module.css';

type Open = 'menu' | 'ask' | null;
type View = 'thread' | 'new-chat';

export interface DeskShortcut {
  label: string;
  keys: readonly string[];
}

const APP_MENUS = ['File', 'Edit', 'View', 'Window', 'Help'] as const;

/**
 * The app where it lives: a Mac's desktop, with the window, its menu bar icon and Quick Ask. The
 * menu carries the app's own entries, and Quick Ask answers to the same keys on this page.
 */
export function MacDesk({
  windows,
  greeting,
  quickAsk,
  shortcuts,
}: {
  windows: Record<View, ReactNode>;
  greeting: string;
  quickAsk: DeskShortcut;
  /** The other global shortcuts, which the menu prints and only the app can run. */
  shortcuts: readonly DeskShortcut[];
}) {
  const id = useId();
  const [open, setOpen] = useState<Open>(null);
  const [view, setView] = useState<View>('thread');
  const field = useRef<HTMLTextAreaElement>(null);
  const tray = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey && event.shiftKey && event.code === 'Space') {
        event.preventDefault();
        setOpen((now) => (now === 'ask' ? null : 'ask'));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (open === 'ask') field.current?.focus({ preventScroll: true });
  }, [open]);

  const show = (next: View) => {
    setView(next);
    setOpen(null);
    tray.current?.focus();
  };

  return (
    <div
      className={styles['desk']}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return;
        setOpen(null);
        tray.current?.focus();
      }}
    >
      <div className={styles['menubar']}>
        <span className={styles['app']} aria-hidden="true">
          {PRODUCT_NAMES.desktop}
        </span>
        <span className={styles['menus']} aria-hidden="true">
          {APP_MENUS.map((menu) => (
            <span key={menu}>{menu}</span>
          ))}
        </span>
        <div className={styles['end']}>
          <button
            ref={tray}
            type="button"
            className={styles['tray']}
            aria-label={`${PRODUCT_NAMES.desktop} menu`}
            aria-expanded={open === 'menu'}
            aria-controls={`${id}-menu`}
            onClick={() => setOpen(open === 'menu' ? null : 'menu')}
          >
            <AgiMark size={16} />
          </button>
          <span className={styles['system']} aria-hidden="true">
            <BatteryFull />
            <Wifi />
            <span>9:41</span>
          </span>
        </div>
        <div id={`${id}-menu`} className={styles['menu']} hidden={open !== 'menu'}>
          <button type="button" onClick={() => show('thread')}>
            Open {PRODUCT_NAMES.desktop}
          </button>
          <button type="button" onClick={() => show('new-chat')}>
            New Chat
          </button>
          <hr />
          <button type="button" onClick={() => setOpen('ask')}>
            {quickAsk.label}
            <kbd>{quickAsk.keys.join('')}</kbd>
          </button>
          <div aria-hidden="true">
            {shortcuts.map((shortcut) => (
              <span key={shortcut.label}>
                {shortcut.label}
                <kbd>{shortcut.keys.join('')}</kbd>
              </span>
            ))}
            <hr />
            <span>Check for Updates…</span>
            <hr />
            <span>Quit {PRODUCT_NAMES.desktop}</span>
          </div>
        </div>
      </div>

      <div className={styles['window']} data-behind={open === 'ask' || undefined}>
        <Window shared>
          <div key={view} className={styles['view']}>
            {windows[view]}
          </div>
        </Window>
      </div>

      <div
        className={styles['ask']}
        data-open={open === 'ask' || undefined}
        hidden={open !== 'ask'}
      >
        <AgiMark size={36} />
        <p>{greeting}</p>
        <form action={CHAT_ROOT_HREF} method="get">
          <label className="sr-only" htmlFor={`${id}-ask`}>
            Ask a question
          </label>
          <textarea
            ref={field}
            id={`${id}-ask`}
            data-composer-textarea=""
            name="starterPrompt"
            rows={2}
            maxLength={2000}
            required
            placeholder="Ask AGI"
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }}
          />
          <button type="submit">
            <span>Send in {PRODUCT_NAMES.chat}</span>
            <ArrowUp aria-hidden="true" />
          </button>
        </form>
      </div>

      <p className={styles['hint']}>
        <button type="button" onClick={() => setOpen(open === 'ask' ? null : 'ask')}>
          {open === 'ask' ? `Close ${quickAsk.label}` : `Open ${quickAsk.label}`}
        </button>
        <span className={styles['keys']}>
          or press
          {quickAsk.keys.map((key) => (
            <kbd key={key}>{key}</kbd>
          ))}
        </span>
      </p>
    </div>
  );
}
