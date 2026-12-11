import { afterEach, describe, expect, it, vi } from 'vitest';

const toastError = vi.hoisted(() => vi.fn());
vi.mock('sonner', () => ({ toast: { error: toastError } }));

import { COPY_FAILED_NOTICE, copyTextToClipboard } from './clipboard';

function setClipboard(writeText: ((text: string) => Promise<void>) | undefined) {
  Object.defineProperty(navigator, 'clipboard', {
    value: writeText ? { writeText } : undefined,
    configurable: true,
  });
}

function setExecCommand(impl: ((command: string) => boolean) | undefined) {
  Object.defineProperty(document, 'execCommand', { value: impl, configurable: true });
}

afterEach(() => {
  toastError.mockClear();
  setExecCommand(undefined);
});

describe('copyTextToClipboard', () => {
  it('returns true when the clipboard accepts the write', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard(writeText);
    await expect(copyTextToClipboard('hello')).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith('hello');
    expect(toastError).not.toHaveBeenCalled();
  });

  it('handles a NotAllowedError rejection without throwing and shows the notice', async () => {
    setClipboard(vi.fn().mockRejectedValue(new DOMException('denied', 'NotAllowedError')));
    setExecCommand(() => false);
    await expect(copyTextToClipboard('hello')).resolves.toBe(false);
    expect(toastError).toHaveBeenCalledWith(COPY_FAILED_NOTICE);
  });

  it('falls back to a selection copy when the write is refused', async () => {
    setClipboard(vi.fn().mockRejectedValue(new DOMException('denied', 'NotAllowedError')));
    const exec = vi.fn(() => true);
    setExecCommand(exec);
    await expect(copyTextToClipboard('hello')).resolves.toBe(true);
    expect(exec).toHaveBeenCalledWith('copy');
    expect(toastError).not.toHaveBeenCalled();
  });

  it('stays quiet when the caller shows its own failed state', async () => {
    setClipboard(undefined);
    await expect(copyTextToClipboard('hello', { notify: false })).resolves.toBe(false);
    expect(toastError).not.toHaveBeenCalled();
  });
});
