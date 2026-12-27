type TranscriptMarkdown = typeof import('@agiworkforce/unified-chat');

let preload: Promise<TranscriptMarkdown | null> | null = null;

/**
 * The code that draws the text of a message. Every reader takes it from here, because another
 * import of the same package can be another file to fetch. Null when it could not be fetched;
 * the next call asks again.
 */
export function preloadTranscriptMarkdown(): Promise<TranscriptMarkdown | null> {
  preload ??= import('@agiworkforce/unified-chat').catch(() => {
    preload = null;
    return null;
  });
  return preload;
}

/** Fetches it while the page has nothing else to do, so the first message can be shown offline. */
export function preloadTranscriptMarkdownWhenIdle(): () => void {
  if (typeof window.requestIdleCallback !== 'function') {
    const timer = setTimeout(() => void preloadTranscriptMarkdown(), 0);
    return () => clearTimeout(timer);
  }
  const handle = window.requestIdleCallback(() => void preloadTranscriptMarkdown());
  return () => window.cancelIdleCallback(handle);
}
