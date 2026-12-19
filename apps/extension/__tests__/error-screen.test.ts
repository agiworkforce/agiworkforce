import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const catalog = JSON.parse(
  readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), '..', '_locales', 'en', 'messages.json'),
    'utf8',
  ),
) as Record<string, { message: string }>;

beforeEach(() => {
  vi.resetModules();
  document.body.replaceChildren();
  (globalThis as { chrome?: unknown }).chrome = {
    i18n: { getMessage: (key: string) => catalog[key]?.message ?? '', getUILanguage: () => 'en' },
    runtime: { getURL: (path: string) => `chrome-extension://test/${path}` },
  };
});
afterEach(() => vi.restoreAllMocks());

const screenRoot = () =>
  document.querySelector<HTMLElement>('[data-agi-error-screen]')?.shadowRoot ?? null;

describe('branded error screen', () => {
  it('names the problem in plain words, draws the illustration and offers one way out', async () => {
    const { showErrorScreen } = await import('../src/features/surface/errorScreen');
    const onAction = vi.fn();
    showErrorScreen({ onAction });
    const root = screenRoot()!;
    expect(root.querySelector('[role="alert"] h1')?.textContent).toBe('AGI hit a problem');
    expect(root.querySelector('p')?.textContent).toBe(
      'Something stopped this page from loading. Try again to continue.',
    );
    expect(root.querySelector('svg')).not.toBeNull();
    const retry = root.querySelector<HTMLButtonElement>('button')!;
    expect(retry.textContent).toBe('Try again');
    retry.click();
    expect(onAction).toHaveBeenCalledOnce();
  });

  it('shows once, however many failures arrive', async () => {
    const { showErrorScreen } = await import('../src/features/surface/errorScreen');
    showErrorScreen();
    showErrorScreen();
    expect(document.querySelectorAll('[data-agi-error-screen]')).toHaveLength(1);
  });

  it('covers an error thrown while the script loads, and leaves later errors to the page', async () => {
    const { guardStartup } = await import('../src/features/surface/errorScreen');
    let loaded = false;
    guardStartup(() => loaded);
    loaded = true;
    window.dispatchEvent(new ErrorEvent('error', { message: 'late' }));
    expect(screenRoot()).toBeNull();
    loaded = false;
    window.dispatchEvent(new ErrorEvent('error', { message: 'early' }));
    expect(screenRoot()).not.toBeNull();
  });
});
