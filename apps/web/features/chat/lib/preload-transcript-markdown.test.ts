import { beforeEach, describe, expect, it, vi } from 'vitest';

const { fetched } = vi.hoisted(() => ({ fetched: { reachable: true } }));

vi.mock('@agiworkforce/unified-chat', () => {
  if (!fetched.reachable) throw new Error('Failed to load chunk');
  return { MarkdownContent: {} };
});

describe('preloadTranscriptMarkdown', () => {
  beforeEach(() => {
    vi.resetModules();
    fetched.reachable = true;
  });

  it('answers null without a connection, and asks again once there is one', async () => {
    const { preloadTranscriptMarkdown } = await import('./preload-transcript-markdown');

    fetched.reachable = false;
    await expect(preloadTranscriptMarkdown()).resolves.toBeNull();
    fetched.reachable = true;
    await expect(preloadTranscriptMarkdown()).resolves.toHaveProperty('MarkdownContent');
  });

  it('reuses one module request across repeated composer intent', async () => {
    const { preloadTranscriptMarkdown } = await import('./preload-transcript-markdown');

    const first = preloadTranscriptMarkdown();
    const second = preloadTranscriptMarkdown();

    expect(second).toBe(first);
    await expect(first).resolves.toBeDefined();
  });
});
