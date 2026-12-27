import { act } from '@testing-library/react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Sidebar } from '../Sidebar';

let root: Root | null = null;
let container: HTMLDivElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  container = null;
  vi.restoreAllMocks();
});

function sidebar(collapsed: boolean) {
  return (
    <Sidebar
      sessions={[]}
      mode="cloud"
      collapsed={collapsed}
      onNewChat={vi.fn()}
      onOpenSearch={vi.fn()}
      onSelect={vi.fn()}
      onRename={vi.fn()}
      onDelete={vi.fn()}
      onToggleCollapse={vi.fn()}
    />
  );
}

function stubPlatform(platform: string) {
  vi.spyOn(window.navigator, 'platform', 'get').mockReturnValue(platform);
}

function attribute(name: string, label: string): string | null {
  const button = container?.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  return button?.getAttribute(name) ?? null;
}

describe.each([
  ['a Mac host serving a Windows browser', 'MacIntel', 'Win32', 'Control'],
  ['a Linux host serving a Mac browser', 'Linux x86_64', 'MacIntel', 'Meta'],
])('sidebar shortcuts hydrate from %s', (_name, serverPlatform, clientPlatform, modifier) => {
  it.each([
    ['open', false],
    ['folded', true],
  ])('renders the same chord on both sides in the %s list', async (_view, collapsed) => {
    stubPlatform(serverPlatform);
    const html = renderToString(sidebar(collapsed));

    vi.restoreAllMocks();
    stubPlatform(clientPlatform);
    const errors: unknown[][] = [];
    vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      errors.push(args);
    });
    container = document.createElement('div');
    container.innerHTML = html;
    document.body.appendChild(container);
    const recoverable: unknown[] = [];
    await act(async () => {
      root = hydrateRoot(container!, sidebar(collapsed), {
        onRecoverableError: (error) => recoverable.push(error),
      });
    });

    expect(recoverable).toEqual([]);
    expect(errors.map((args) => String(args[0]))).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/hydrat|did(n't| not) match/i)]),
    );
    expect(attribute('aria-keyshortcuts', collapsed ? 'Open list' : 'Close list')).toBe(
      `${modifier}+B`,
    );
    if (!collapsed) {
      expect(attribute('aria-keyshortcuts', 'Search')).toBe(`${modifier}+Shift+F`);
    }
  });
});
