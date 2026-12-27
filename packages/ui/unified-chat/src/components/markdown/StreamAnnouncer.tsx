import React, { useEffect, useRef, useState } from 'react';

export const STREAM_ANNOUNCE_INTERVAL_MS = 2000;
// Once the last words have been read, the live region is emptied. Left in place,
// its hidden copy of the closing sentence is found a second time by find in page
// and rides along when the reply is selected and copied.
export const STREAM_ANNOUNCE_CLEAR_MS = 5000;

// A token is not a word. Announcing up to the last whitespace keeps a screen
// reader from reading half a word and then the same word again a moment later.
function wordBoundedDelta(source: string, from: number): string {
  const pending = source.slice(from);
  for (let i = pending.length - 1; i >= 0; i -= 1) {
    if (/\s/.test(pending[i] ?? '')) return pending.slice(0, i + 1);
  }
  return '';
}

export function announcementPlainText(markdown: string): string {
  return markdown
    .replace(/^\s*(```|~~~).*$/gm, ' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/[*`~]+/g, '')
    .replace(/(^|\s)_+|_+(?=\s|$)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * The text a polite live region should carry for a message that is streaming.
 * Each tick announces only what arrived since the last one, so the reader hears
 * the answer once as it lands rather than the whole message on every token.
 */
export function useStreamAnnouncement(
  text: string,
  isStreaming: boolean,
  intervalMs: number = STREAM_ANNOUNCE_INTERVAL_MS,
  flushTail: boolean = true,
): string {
  const [announcement, setAnnouncement] = useState('');
  const latestRef = useRef(text);
  const consumedRef = useRef(0);
  const wasStreamingRef = useRef(false);
  const flushTailRef = useRef(flushTail);

  useEffect(() => {
    latestRef.current = text;
    // Text that was taken away can come back as other words, which have not been read.
    consumedRef.current = Math.min(consumedRef.current, text.length);
  }, [text]);

  useEffect(() => {
    flushTailRef.current = flushTail;
  }, [flushTail]);

  useEffect(() => {
    if (!isStreaming) return;
    const id = setInterval(() => {
      const ready = wordBoundedDelta(latestRef.current, consumedRef.current);
      if (!ready.trim()) return;
      consumedRef.current += ready.length;
      setAnnouncement(announcementPlainText(ready));
    }, intervalMs);
    return () => clearInterval(id);
  }, [isStreaming, intervalMs]);

  useEffect(() => {
    if (isStreaming) {
      wasStreamingRef.current = true;
      return;
    }
    if (!wasStreamingRef.current) {
      consumedRef.current = latestRef.current.length;
      return;
    }
    wasStreamingRef.current = false;
    const tail = latestRef.current.slice(consumedRef.current).trim();
    consumedRef.current = latestRef.current.length;
    if (tail && flushTailRef.current) setAnnouncement(announcementPlainText(tail));
    const clearId = setTimeout(() => setAnnouncement(''), STREAM_ANNOUNCE_CLEAR_MS);
    return () => clearTimeout(clearId);
  }, [isStreaming]);

  return announcement;
}

export interface StreamAnnouncerProps {
  /** The full text rendered so far, which the announcer reads the tail of. */
  text: string;
  isStreaming: boolean;
  announceIntervalMs?: number;
  /**
   * False when the surface already announces that the answer stopped, so the
   * unread tail of a stopped answer is not read out after that announcement.
   */
  flushTail?: boolean;
  children: React.ReactNode;
}

export function StreamAnnouncer({
  text,
  isStreaming,
  announceIntervalMs,
  flushTail,
  children,
}: StreamAnnouncerProps) {
  const announcement = useStreamAnnouncement(text, isStreaming, announceIntervalMs, flushTail);
  const [hasStreamed, setHasStreamed] = useState(isStreaming);
  if (isStreaming && !hasStreamed) setHasStreamed(true);
  return (
    <>
      {children}
      {hasStreamed && (
        <span
          data-testid="stream-announcer"
          className="sr-only select-none"
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          {announcement}
        </span>
      )}
    </>
  );
}
