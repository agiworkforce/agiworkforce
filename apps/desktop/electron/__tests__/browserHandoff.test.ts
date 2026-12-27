import { beforeEach, describe, expect, it, vi } from 'vitest';
type ComposerFocusModule = typeof import('../composerFocus');

const composerFocused = vi.fn(async () => true);

vi.mock('../composerFocus', async (importOriginal) => ({
  ...(await importOriginal<ComposerFocusModule>()),
  focusPageComposer: composerFocused,
}));
const { deliverBrowserHandoff } = await import('../browserHandoff');

const PAGE_PICTURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);

function chatWindow(takesPictures = true, url = 'https://agiworkforce.com/chat') {
  const webContents = {
    isDestroyed: () => false,
    getURL: () => url,
    focus: vi.fn(),
    executeJavaScript: vi.fn(async (_script: string) => takesPictures),
    insertText: vi.fn(async () => undefined),
  };
  const window = {
    isDestroyed: () => false,
    isMinimized: () => false,
    restore: vi.fn(),
    show: vi.fn(),
    focus: vi.fn(),
    webContents,
  };
  return {
    webContents,
    window: window as unknown as Parameters<typeof deliverBrowserHandoff>[0],
  };
}

beforeEach(() => {
  composerFocused.mockReset().mockResolvedValue(true);
});

describe('a page picture handed over from the browser', () => {
  it('is handed to the composer without the clipboard', async () => {
    const { window, webContents } = chatWindow();

    await deliverBrowserHandoff(window, { kind: 'page-capture', png: PAGE_PICTURE });

    expect(webContents.executeJavaScript).toHaveBeenCalledTimes(1);
    expect(webContents.executeJavaScript.mock.calls[0]?.[0]).toContain(
      PAGE_PICTURE.toString('base64'),
    );
  });

  it('fails when the chat does not take it, so the browser can say so', async () => {
    const { window } = chatWindow(false);
    await expect(
      deliverBrowserHandoff(window, { kind: 'page-capture', png: PAGE_PICTURE }),
    ).rejects.toThrow(/did not take the picture/);
  });

  it('is handed to nothing when no chat is open', async () => {
    composerFocused.mockResolvedValue(false);
    const { window, webContents } = chatWindow();

    await expect(
      deliverBrowserHandoff(window, { kind: 'page-capture', png: PAGE_PICTURE }),
    ).rejects.toThrow(/No chat is open/);

    expect(webContents.executeJavaScript).not.toHaveBeenCalled();
  });
});

describe('a selection handed over from the browser', () => {
  it('is typed into the composer as a quote with its source, without the clipboard', async () => {
    const { window, webContents } = chatWindow();

    await deliverBrowserHandoff(window, {
      kind: 'selection',
      text: 'first line\nsecond line',
      url: 'https://example.com/article',
    });

    expect(webContents.insertText).toHaveBeenCalledWith(
      '> first line\n> second line\n\nSource: https://example.com/article\n\n',
    );
  });
});

describe('a window that shows another site', () => {
  const COMMENT_BOX = 'https://github.com/agiworkforce/app/issues/1';

  it.each([
    { kind: 'page-capture', png: PAGE_PICTURE },
    { kind: 'selection', text: 'private words', url: 'https://mail.example.com/' },
  ] as const)('is handed no $kind, and no script runs in it', async (handoff) => {
    const { window, webContents } = chatWindow(true, COMMENT_BOX);

    await expect(deliverBrowserHandoff(window, handoff)).rejects.toThrow(/No chat is open/);

    expect(composerFocused).not.toHaveBeenCalled();
    expect(webContents.executeJavaScript).not.toHaveBeenCalled();
    expect(webContents.insertText).not.toHaveBeenCalled();
  });

  it.each([
    { kind: 'page-capture', png: PAGE_PICTURE },
    { kind: 'selection', text: 'private words', url: 'https://mail.example.com/' },
  ] as const)('is handed no $kind when it went there meanwhile', async (handoff) => {
    const { window, webContents } = chatWindow();
    composerFocused.mockImplementation(async () => {
      webContents.getURL = () => COMMENT_BOX;
      return true;
    });

    await expect(deliverBrowserHandoff(window, handoff)).rejects.toThrow();

    expect(webContents.executeJavaScript).not.toHaveBeenCalled();
    expect(webContents.insertText).not.toHaveBeenCalled();
  });
});
