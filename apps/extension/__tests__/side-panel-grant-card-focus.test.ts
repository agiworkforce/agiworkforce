import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APPROVAL_ARMING_DELAY_MS } from '../src/features/side-panel/approvalArming';
import {
  buildBrowserTaskStartCard,
  buildHistorySearchCard,
  buildSiteGrantCard,
} from '../src/features/side-panel/bubbles';

const here = dirname(fileURLToPath(import.meta.url));
const getMessage = (key: string) => key;

const cards = [
  {
    name: 'site access',
    build: (onDecide: (value: unknown) => void) =>
      buildSiteGrantCard({ host: 'example.com', scope: 'act', onDecide }),
    granted: 'once',
    declined: 'decline',
  },
  {
    name: 'task start',
    build: (onDecide: (value: unknown) => void) =>
      buildBrowserTaskStartCard({ goal: 'Open the jobs page', onDecide }),
    granted: true,
    declined: false,
  },
  {
    name: 'history search',
    build: (onDecide: (value: unknown) => void) =>
      buildHistorySearchCard({ query: 'lake', days: 7, onDecide }),
    granted: true,
    declined: false,
  },
] as const;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('chrome', { i18n: { getMessage, getUILanguage: () => 'en' } });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe('browser grant cards', () => {
  it.each(cards)('the $name card takes focus itself, not its first button', ({ build }) => {
    const card = build(vi.fn());
    document.body.appendChild(card);
    card.focus();

    expect(document.activeElement).toBe(card);
  });

  it.each(cards)(
    'a press already under way when the $name card appears grants nothing',
    ({ build, granted }) => {
      const onDecide = vi.fn();
      const card = build(onDecide);
      document.body.appendChild(card);

      card.querySelector<HTMLButtonElement>('button')!.click();
      expect(onDecide).not.toHaveBeenCalled();

      vi.advanceTimersByTime(APPROVAL_ARMING_DELAY_MS);
      card.querySelector<HTMLButtonElement>('button')!.click();
      expect(onDecide).toHaveBeenCalledExactlyOnceWith(granted);
    },
  );

  it.each(cards)('the $name card can be declined at once', ({ build, declined }) => {
    const onDecide = vi.fn();
    const card = build(onDecide);
    document.body.appendChild(card);

    [...card.querySelectorAll<HTMLButtonElement>('button')].at(-1)!.click();

    expect(onDecide).toHaveBeenCalledExactlyOnceWith(declined);
  });

  it('the side panel focuses each grant card rather than its first button', () => {
    const sidePanel = readFileSync(resolve(here, '..', 'src/side_panel.ts'), 'utf8');
    expect(sidePanel).not.toContain("card.querySelector('button')?.focus()");
  });
});
