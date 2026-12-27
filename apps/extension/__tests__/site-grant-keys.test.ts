/**
 * R05: "Always allow on this site" on a host with a port was pressed and the request never resolved.
 * The cause was not a key: every grant and every read of one use the same origin key (scheme, host
 * and port), checked here with the real stores for http with a port and for https with none. What was
 * lost is the press itself: a card ignored a press made in its first 600 ms with no sign, and stayed
 * on screen waiting for an answer that was already given. Its buttons are now visibly disabled for
 * that moment and enabled when it ends, and the press after it settles the request.
 *
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  browserControlHostPattern,
  grantBrowserControlConsent,
  hasBrowserControlConsent,
  originApprovedForBrowserControl,
  originApprovedForSensitiveRead,
  writeSensitiveReadApproval,
} from '../src/features/computer-use/browserControlConsent';
import { taskSiteGrants } from '../src/features/computer-use/taskSiteGrants';
import { normalizeApprovedSiteOrigin } from '../src/features/options/site-allowlist';
import { buildSiteGrantCard } from '../src/features/side-panel/bubbles';
import { APPROVAL_ARMING_DELAY_MS } from '../src/features/side-panel/approvalArming';
import { readUserSiteAllowlist } from '../src/features/site-policy/store';
import { packagedManifest } from './fixtures/packaged-manifest';

const ORIGINS = [
  'http://www.qa-bank-1209.com:8765',
  'https://shop.example.com',
  'http://qa-fixtures-1209.com:8765',
  'https://careers.example.com:8443',
];

function memoryChrome(initial: Record<string, unknown> = {}) {
  const data: Record<string, unknown> = { ...initial };
  const local = {
    data,
    get: vi.fn(async (keys?: string | string[] | null) => {
      const names =
        keys === undefined || keys === null
          ? Object.keys(data)
          : typeof keys === 'string'
            ? [keys]
            : keys;
      return Object.fromEntries(
        names.filter((name) => name in data).map((name) => [name, data[name]]),
      );
    }),
    set: vi.fn(async (items: Record<string, unknown>) => {
      Object.assign(data, items);
    }),
  };
  vi.stubGlobal('chrome', {
    runtime: { getManifest: packagedManifest },
    storage: { local, managed: { get: vi.fn(async () => ({})) } },
    permissions: { contains: vi.fn(async () => true), request: vi.fn(async () => true) },
  });
  return local;
}

describe('every grant and every read of one use the same origin key', () => {
  beforeEach(() => {
    memoryChrome();
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each(ORIGINS)(
    '"Always allow" for %s is found by the waiter that follows it',
    async (origin) => {
      const local = memoryChrome();
      // What the card writes on "Always allow": the allowlist entry, then browser-control consent.
      await local.set({ agi_site_allowlist: [origin] });
      await grantBrowserControlConsent(origin);
      // What the waiter reads, in the same words the card and the worker both use.
      expect(await originApprovedForBrowserControl(origin)).toBe(true);
      expect(await hasBrowserControlConsent(origin)).toBe(true);
      expect(await readUserSiteAllowlist()).toContain(origin);
      // The key keeps the port: another port of the same name is another site.
      const otherPort = origin.startsWith('https') ? 'https://careers.example.com:9' : `${origin}9`;
      if (otherPort !== origin)
        expect(await originApprovedForBrowserControl(otherPort)).toBe(false);
    },
  );

  it.each(ORIGINS)(
    'the private-address "Allow" and the sensitive read approval agree for %s',
    async (origin) => {
      memoryChrome();
      await writeSensitiveReadApproval(origin);
      expect(await originApprovedForSensitiveRead(origin)).toBe(true);
    },
  );

  it.each(ORIGINS)(
    'a one-time grant for %s is found by the page address and by the origin',
    async (origin) => {
      const granted = taskSiteGrants.give({
        grantId: `site_once_${crypto.randomUUID()}`,
        task: 'reply-a',
        panelId: 'panel-a',
        origin: `${origin}/signin.html`,
        tabId: 1,
        use: 'act',
      });
      expect(granted?.origin).toBe(origin);
      expect(taskSiteGrants.covers('reply-a', origin)).toBe(true);
      expect(taskSiteGrants.covers('reply-a', `${origin}/other/page?x=1`)).toBe(true);
      await taskSiteGrants.endTask('reply-a');
      expect(taskSiteGrants.covers('reply-a', origin)).toBe(false);
    },
  );

  it.each(ORIGINS)('the host pattern asked of Chrome for %s is the same key', (origin) => {
    expect(browserControlHostPattern(origin)).toBe(`${origin}/*`);
    expect(normalizeApprovedSiteOrigin(`${origin}/signin.html#top`)).toBe(origin);
    expect(normalizeApprovedSiteOrigin(origin.replace('//', '//User:Pw@'))).toBe(origin);
  });
});

describe('a card press is never lost without a sign', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '';
    vi.stubGlobal('chrome', {
      i18n: { getMessage: (key: string) => key, getUILanguage: () => 'en' },
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function press(card: HTMLElement, label: string): HTMLButtonElement {
    const button = [...card.querySelectorAll('button')].find(
      (candidate) => candidate.textContent === label,
    );
    if (!button) throw new Error(`no ${label} button`);
    return button;
  }

  it.each(ORIGINS.map((origin) => new URL(origin).host))(
    'settles the request for %s with the press that follows the arming delay, once',
    (host) => {
      const decisions: string[] = [];
      const card = buildSiteGrantCard({
        host,
        scope: 'act',
        allowOnce: false,
        allowAlways: true,
        onDecide: (choice) => decisions.push(choice),
      });
      document.body.append(card);
      const always = press(card, 'spBrowserAccessAlways');
      // Pressed in the first instant: refused with a sign (disabled), nothing settles, the card stays.
      expect(always.disabled).toBe(true);
      expect(always.getAttribute('aria-busy')).toBe('true');
      always.click();
      expect(decisions).toEqual([]);
      expect(card.isConnected).toBe(true);
      // Decline is never held back.
      expect(press(card, 'spBrowserAccessDecline').disabled).toBe(false);
      // After the delay the same button answers, and only once.
      vi.advanceTimersByTime(APPROVAL_ARMING_DELAY_MS);
      expect(always.disabled).toBe(false);
      expect(always.hasAttribute('aria-busy')).toBe(false);
      always.click();
      always.click();
      expect(decisions).toEqual(['always']);
      expect([...card.querySelectorAll('button')].every((button) => button.disabled)).toBe(true);
    },
  );

  it('does not enable a button again after the person answered with the other', () => {
    const decisions: string[] = [];
    const card = buildSiteGrantCard({
      host: 'qa-bank-1209.com:8765',
      scope: 'act',
      allowOnce: false,
      allowAlways: true,
      onDecide: (choice) => decisions.push(choice),
    });
    document.body.append(card);
    press(card, 'spBrowserAccessDecline').click();
    vi.advanceTimersByTime(APPROVAL_ARMING_DELAY_MS * 2);
    expect(decisions).toEqual(['decline']);
    expect(press(card, 'spBrowserAccessAlways').disabled).toBe(true);
  });
});
