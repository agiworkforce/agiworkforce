'use client';

import { useSyncExternalStore } from 'react';

const IN_FLOW = 'flow';
const AT_THE_BOX = 'box';
const WAITING = 'wait';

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

export function useProductNoticeHost(): HTMLElement | null {
  return useSyncExternalStore(
    subscribe,
    () => host,
    () => null,
  );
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
  return (
    <div
      ref={attachHost}
      data-product-notice-host={waiting ? WAITING : atTheBox ? AT_THE_BOX : inFlow ? IN_FLOW : ''}
      className={inFlow ? 'shrink-0' : waiting ? 'hidden' : 'contents'}
    />
  );
}
