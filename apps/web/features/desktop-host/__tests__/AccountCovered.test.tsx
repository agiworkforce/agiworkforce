import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { HostBridge } from '@agiworkforce/local-runtime-contract';

const shell = vi.hoisted(() => ({
  link: (_url: string): void => undefined,
  hotkey: (): void => undefined,
  push: vi.fn(),
  host: null as unknown,
}));

vi.mock('../lib/host', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useDesktopHost: () => shell.host,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: shell.push }) }));

import { ACCOUNT_COVERED_ATTRIBUTE } from '@shared/lib/account-cover';
import { useDesktopDeepLinks } from '../hooks/use-desktop-deep-links';
import { useDesktopVoiceHotkey } from '../hooks/use-desktop-voice-hotkey';
import { conversationDeepLink } from '../lib/deep-links';
import { closePanelWindow, detachPanel } from '../lib/panel-windows';

const LINK = conversationDeepLink('abc-123');

beforeEach(() => {
  shell.push.mockClear();
  shell.host = {
    onDeepLink: (callback: (url: string) => void) => {
      shell.link = callback;
      return () => undefined;
    },
    onVoiceHotkey: (callback: () => void) => {
      shell.hotkey = callback;
      return () => undefined;
    },
  } as unknown as HostBridge;
});

afterEach(() => {
  document.documentElement.removeAttribute(ACCOUNT_COVERED_ATTRIBUTE);
  vi.restoreAllMocks();
});

it('opens no link and starts no dictation while the account is covered', () => {
  const dictate = vi.fn();
  renderHook(() => useDesktopDeepLinks());
  renderHook(() => useDesktopVoiceHotkey(dictate));

  document.documentElement.setAttribute(ACCOUNT_COVERED_ATTRIBUTE, '');
  shell.link(LINK);
  shell.hotkey();
  expect(shell.push).not.toHaveBeenCalled();
  expect(dictate).not.toHaveBeenCalled();

  document.documentElement.removeAttribute(ACCOUNT_COVERED_ATTRIBUTE);
  shell.link(LINK);
  shell.hotkey();
  expect(shell.push).toHaveBeenCalledExactlyOnceWith('/chat/abc-123');
  expect(dictate).toHaveBeenCalledOnce();
});

it('covers a panel in a window of its own as well', async () => {
  const child = document.implementation.createHTMLDocument('');
  vi.spyOn(window, 'open').mockReturnValue({
    document: child,
    addEventListener: () => undefined,
    close: () => undefined,
    focus: () => undefined,
  } as unknown as Window);
  detachPanel('work');
  document.documentElement.setAttribute(ACCOUNT_COVERED_ATTRIBUTE, '');
  await vi.waitFor(() =>
    expect(child.documentElement.hasAttribute(ACCOUNT_COVERED_ATTRIBUTE)).toBe(true),
  );
  closePanelWindow('work');
});
