'use client';

import { useSyncExternalStore } from 'react';

const IN_FLOW = 'flow';
const AT_THE_BOX = 'box';
const WAITING = 'wait';

/** The served page holds a place for the notices that React has not taken over yet. */
export const HOST_ON_ITS_WAY = 'on-its-way';

let host: HTMLElement | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function setHost(next: HTMLElement | null): void {
  host = next;
  listeners.forEach((listener) => listener());
}

function attachHost(element: HTMLDivElement | null) {
  if (!element) return;
  setHost(element);
  return () => {
    if (host === element) setHost(null);
  };
}

function readHost(): HTMLElement | typeof HOST_ON_ITS_WAY | null {
  return host ?? (document.querySelector('[data-product-notice-host]') ? HOST_ON_ITS_WAY : null);
}

/** Null on a page that has no place of its own for the notices. */
export function useProductNoticeHost(): HTMLElement | typeof HOST_ON_ITS_WAY | null {
  return useSyncExternalStore(subscribe, readHost, () => null);
}

/** True where the notices push the page down instead of floating over it. */
export function noticesTakeTheirOwnBand(noticeHost: HTMLElement | null): boolean {
  return noticeHost === null || noticeHost.dataset['productNoticeHost'] !== '';
}

/** True where the notices stand among the other notices above the message box. */
export function noticesStandAtTheBox(noticeHost: HTMLElement | null): boolean {
  return noticeHost?.dataset['productNoticeHost'] === AT_THE_BOX;
}

/**
 * `inFlow` is for a column whose header and content follow one another: the
 * notices take their own band between them. `atTheBox` is for the chat, where a
 * notice stands above the message box and its width. Without either they float below the
 * header and the shell reserves their height through `--agi-product-notice-inset`.
 * `waiting` is for a page on its way: the notices stay out of sight until it has a place for
 * them, so they never appear in one spot and jump to another.
 */
export function ProductNoticeHost({
  inFlow = false,
  atTheBox = false,
  waiting = false,
}: {
  inFlow?: boolean;
  atTheBox?: boolean;
  waiting?: boolean;
}) {
  const place = waiting ? WAITING : atTheBox ? AT_THE_BOX : inFlow ? IN_FLOW : '';
  return (
    <div
      // Another place is another host, or the notices would not hear of it.
      key={place}
      ref={attachHost}
      data-product-notice-host={place}
      className={waiting ? 'hidden' : inFlow ? 'shrink-0' : 'contents'}
    />
  );
}
