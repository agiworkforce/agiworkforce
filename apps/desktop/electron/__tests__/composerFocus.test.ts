import { describe, expect, it, vi } from 'vitest';
import type { BrowserWindow } from 'electron';

vi.mock('electron', () => ({}));

const { focusComposerWhenReady, focusMessageBox, focusPageComposer } =
  await import('../composerFocus');

function windowLike(destroyed = () => false): BrowserWindow {
  return { isDestroyed: destroyed } as unknown as BrowserWindow;
}

function showPage(html: string): void {
  document.body.innerHTML = html;
  for (const element of document.querySelectorAll<HTMLElement>('textarea')) {
    const side = element.closest('[hidden]') ? 0 : 20;
    element.getBoundingClientRect = () => new DOMRect(0, 0, side, side);
  }
}

const SIDE_CHAT = '<textarea id="side"></textarea>';

describe('finding the message box of a page', () => {
  it('puts the cursor in the message box, not in the side chat after it', () => {
    showPage(`<textarea id="box" data-composer-textarea></textarea>${SIDE_CHAT}`);

    expect(focusMessageBox()).toBe(true);
    expect(document.activeElement?.id).toBe('box');
  });

  it('finds none while the side chat covers the message box', () => {
    showPage(
      `<main hidden><textarea id="box" data-composer-textarea></textarea></main>${SIDE_CHAT}`,
    );

    expect(focusMessageBox()).toBe(false);
    expect(document.activeElement).toBe(document.body);
  });

  it('hands the page the whole search and believes only its yes', async () => {
    const answers: unknown[] = [true, 'yes'];
    const executeJavaScript = vi.fn(async (_script: string, _gesture: boolean) => answers.shift());
    const page = {
      isDestroyed: () => false,
      webContents: { executeJavaScript },
    } as unknown as BrowserWindow;

    await expect(focusPageComposer(page)).resolves.toBe(true);
    await expect(focusPageComposer(page)).resolves.toBe(false);
    expect(executeJavaScript).toHaveBeenCalledWith(`(${focusMessageBox.toString()})()`, true);
  });
});

describe('focusing the composer of a page that is still hydrating', () => {
  it('keeps trying until the composer appears', async () => {
    const focus = vi
      .fn<(win: BrowserWindow) => Promise<boolean>>()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);

    await expect(focusComposerWhenReady(windowLike(), 2000, focus)).resolves.toBe(true);
    expect(focus).toHaveBeenCalledTimes(3);
  });

  it('gives up once the time is spent', async () => {
    const focus = vi.fn<(win: BrowserWindow) => Promise<boolean>>().mockResolvedValue(false);

    await expect(focusComposerWhenReady(windowLike(), 200, focus)).resolves.toBe(false);
    expect(focus.mock.calls.length).toBeGreaterThan(1);
  });

  it('stops when the window closes', async () => {
    const focus = vi.fn<(win: BrowserWindow) => Promise<boolean>>().mockResolvedValue(false);

    await expect(
      focusComposerWhenReady(
        windowLike(() => true),
        2000,
        focus,
      ),
    ).resolves.toBe(false);
    expect(focus).not.toHaveBeenCalled();
  });
});
