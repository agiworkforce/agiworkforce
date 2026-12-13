// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const source = readFileSync(resolve(__dirname, '..', 'src', 'startup_guard.ts'), 'utf-8');

async function loadGuard(): Promise<void> {
  vi.resetModules();
  await import('../src/startup_guard');
}

const screen = () => document.querySelector('[data-agi-error-screen]');

beforeEach(() => {
  document.body.replaceChildren();
  document.documentElement.removeAttribute('data-agi-startup-guarded');
  vi.stubGlobal('chrome', { i18n: { getMessage: (key: string) => `msg:${key}` } });
});

describe('startup guard', () => {
  it('imports nothing, so it still runs when the page module graph cannot load', () => {
    expect(source).not.toMatch(/^\s*import\s/m);
  });

  it('shows the fallback when the page script fails to load', async () => {
    await loadGuard();
    const script = document.createElement('script');
    document.body.appendChild(script);
    script.dispatchEvent(new Event('error'));
    const host = screen();
    expect(host).not.toBeNull();
    expect(host?.shadowRoot?.textContent).toContain('msg:errorScreenTitle');
    expect(host?.shadowRoot?.querySelector('button')?.textContent).toBe('msg:errorScreenRetry');
  });

  it('leaves a failed image or stylesheet alone', async () => {
    await loadGuard();
    const image = document.createElement('img');
    document.body.appendChild(image);
    image.dispatchEvent(new Event('error'));
    expect(screen()).toBeNull();
  });

  it('stays out of the way once the page has installed its own error handling', async () => {
    await loadGuard();
    document.documentElement.setAttribute('data-agi-startup-guarded', '');
    window.dispatchEvent(new ErrorEvent('error', { message: 'late failure' }));
    expect(screen()).toBeNull();
  });
});
