import { describe, expect, it } from 'vitest';
import {
  parseCallerSiteAccessAnswer,
  planSiteAccess,
  sameTurnPage,
  type SiteAccessFacts,
} from '../src/features/computer-use/siteAccess';
import { turnPageStillDescribes } from '../src/features/side-panel/chat-state';

const unapproved: SiteAccessFacts = {
  scope: 'act',
  accountOrigin: false,
  loopback: false,
  sensitive: false,
  allSitesRecorded: false,
  blockedByUser: false,
  policy: { allowed: true },
  approvedForControl: false,
  hostPermission: false,
};

describe('planSiteAccess', () => {
  it('asks in place, to read or to act, on a public name served from a private address', () => {
    const served = { ...unapproved, servedPrivately: true };
    expect(planSiteAccess({ ...served, scope: 'read' })).toEqual({ action: 'ask' });
    expect(planSiteAccess({ ...served, scope: 'act' })).toEqual({ action: 'ask' });
    expect(planSiteAccess({ ...served, approvedForControl: true, hostPermission: true })).toEqual({
      action: 'grant',
    });
    // True localhost keeps the approved-sites list as its only way in for a read.
    expect(planSiteAccess({ ...unapproved, loopback: true, scope: 'read' })).toEqual({
      action: 'deny',
      denial: 'local-page',
    });
  });

  it('never prompts per site on an ordinary site: it says what is missing', () => {
    // The plan has no mode input on purpose: Ask first, Auto, Full access and YOLO share it.
    expect(planSiteAccess(unapproved)).toEqual({ action: 'needs-approval', gap: 'not-approved' });
    expect(planSiteAccess({ ...unapproved, scope: 'read' })).toEqual({
      action: 'needs-approval',
      gap: 'not-approved',
    });
    expect(planSiteAccess({ ...unapproved, hostPermission: true })).toEqual({
      action: 'needs-approval',
      gap: 'not-approved',
    });
  });

  it('tells a missing approval from Chrome limiting access the user already gave', () => {
    expect(planSiteAccess({ ...unapproved, allSitesRecorded: true })).toEqual({
      action: 'needs-approval',
      gap: 'chrome-limited',
    });
  });

  it('grants acting once the one approval and Chrome access are both there', () => {
    expect(
      planSiteAccess({ ...unapproved, approvedForControl: true, hostPermission: true }),
    ).toEqual({ action: 'grant' });
    expect(planSiteAccess({ ...unapproved, approvedForControl: true })).toMatchObject({
      action: 'needs-approval',
    });
  });

  it('grants reading once the user gave the one approval, the least scope that is enough', () => {
    expect(
      planSiteAccess({
        ...unapproved,
        scope: 'read',
        hostPermission: true,
        allSitesRecorded: true,
      }),
    ).toEqual({ action: 'grant' });
  });

  it('does not take Chrome’s grant, held from install, for the user’s agreement to a read', () => {
    expect(planSiteAccess({ ...unapproved, scope: 'read', hostPermission: true })).toEqual({
      action: 'needs-approval',
      gap: 'not-approved',
    });
  });

  it('asks once about a sensitive site, for reading and for acting, until it is approved', () => {
    const bank = { ...unapproved, sensitive: true, hostPermission: true };
    expect(planSiteAccess(bank)).toEqual({ action: 'ask' });
    expect(planSiteAccess({ ...bank, scope: 'read' })).toEqual({ action: 'ask' });
    expect(planSiteAccess({ ...bank, approvedForControl: true })).toEqual({ action: 'grant' });
  });

  it('keeps every denial final, ahead of any grant or prompt', () => {
    const approved = { ...unapproved, approvedForControl: true, hostPermission: true };
    expect(planSiteAccess({ ...approved, accountOrigin: true })).toEqual({
      action: 'deny',
      denial: 'account',
    });
    expect(planSiteAccess({ ...approved, blockedByUser: true })).toEqual({
      action: 'deny',
      denial: 'blocked-by-user',
    });
    expect(
      planSiteAccess({ ...approved, policy: { allowed: false, message: 'Blocked by the org.' } }),
    ).toEqual({ action: 'deny', denial: 'policy', message: 'Blocked by the org.' });
    expect(
      planSiteAccess({
        ...unapproved,
        scope: 'read',
        policy: { allowed: false, message: 'Blocked by the org.' },
      }),
    ).toMatchObject({ action: 'deny', denial: 'policy' });
  });

  it('does not read a local page on the strength of the install-time Chrome grant', () => {
    const local = { ...unapproved, scope: 'read' as const, loopback: true, hostPermission: true };
    expect(planSiteAccess(local)).toEqual({ action: 'deny', denial: 'local-page' });
    expect(planSiteAccess({ ...local, approvedForControl: true })).toEqual({ action: 'grant' });
    // Acting on a local page keeps its prompt, which is how it is approved in the first place.
    expect(planSiteAccess({ ...local, scope: 'act' })).toEqual({ action: 'ask' });
  });
});

describe('parseCallerSiteAccessAnswer', () => {
  it('accepts exactly the statuses a panel can give', () => {
    for (const status of ['granted', 'declined', 'dismissed', 'unavailable'])
      expect(parseCallerSiteAccessAnswer({ status, reason: 'why' })).toEqual({
        status,
        reason: 'why',
      });
  });

  it('treats a missing, boolean or malformed answer as no answer', () => {
    for (const value of [undefined, null, true, false, 'granted', [], {}, { status: 'granted' }])
      expect(parseCallerSiteAccessAnswer(value)).toBeNull();
    expect(parseCallerSiteAccessAnswer({ status: 'maybe', reason: 'x' })).toBeNull();
    expect(parseCallerSiteAccessAnswer({ status: 'granted', reason: 5 })).toBeNull();
  });

  it('bounds the reason it relays', () => {
    const answer = parseCallerSiteAccessAnswer({ status: 'declined', reason: 'x'.repeat(5000) });
    expect(answer?.reason.length).toBe(600);
  });
});

describe('sameTurnPage', () => {
  const source = { tabId: 7, windowId: 2, url: 'https://careers.example.com/en/sites/CX_1' };

  it('keeps the page when a single-page site rewrites its address', () => {
    for (const url of [
      'https://careers.example.com/en/sites/CX_1?mode=location',
      'https://careers.example.com/en/sites/CX_1#results',
      'https://careers.example.com/en/sites/CX_1/jobs?keyword=data',
      'https://careers.example.com/en/sites/CX_1',
    ])
      expect(sameTurnPage(source, { id: 7, windowId: 2, url })).toBe(true);
  });

  it('does not follow another tab, window or origin', () => {
    const url = source.url;
    expect(sameTurnPage(source, { id: 8, windowId: 2, url })).toBe(false);
    expect(sameTurnPage(source, { id: 7, windowId: 3, url })).toBe(false);
    expect(sameTurnPage(source, undefined)).toBe(false);
    expect(sameTurnPage(source, { id: 7, windowId: 2 })).toBe(false);
    for (const other of [
      'https://careers.example.org/en/sites/CX_1',
      'http://careers.example.com/en/sites/CX_1',
      'https://careers.example.com:8443/en/sites/CX_1',
      'https://evil.example.net/?u=https://careers.example.com',
      'chrome://settings',
    ])
      expect(sameTurnPage(source, { id: 7, windowId: 2, url: other })).toBe(false);
  });

  it('has no opinion when the turn has no source page', () => {
    expect(sameTurnPage(null, undefined)).toBe(true);
  });

  it('is what a turn uses, while an attached snapshot still goes stale with its address', async () => {
    const { pageContextStillDescribes } = await import('../src/features/side-panel/chat-state');
    const moved = 'https://careers.example.com/en/sites/CX_1?mode=location';
    expect(turnPageStillDescribes(source, 7, moved)).toBe(true);
    expect(pageContextStillDescribes(source, 7, moved)).toBe(false);
    expect(turnPageStillDescribes(source, 8, source.url)).toBe(false);
    expect(turnPageStillDescribes(source, 7, 'https://other.example.com/')).toBe(false);
  });
});

describe('callerSiteAccessOutcome', () => {
  const dropped = 'The request did not reach the panel.';

  it('lets the action go on only for an explicit grant', async () => {
    const { callerSiteAccessOutcome } = await import('../src/features/computer-use/siteAccess');
    expect(callerSiteAccessOutcome({ status: 'granted', reason: '' }, dropped)).toEqual({
      proceed: true,
    });
    for (const reply of [true, false, undefined, null, 'granted', {}, { status: 'ok', reason: '' }])
      expect(callerSiteAccessOutcome(reply, dropped)).toEqual({
        proceed: false,
        message: dropped,
        declinedByUser: false,
      });
  });

  it('reports the user as declining only when the user pressed Decline', async () => {
    const { callerSiteAccessOutcome } = await import('../src/features/computer-use/siteAccess');
    const result = (status: string) =>
      callerSiteAccessOutcome({ status, reason: `because ${status}` }, dropped);
    expect(result('declined')).toEqual({
      proceed: false,
      message: 'because declined',
      declinedByUser: true,
    });
    for (const status of ['dismissed', 'unavailable'])
      expect(result(status)).toEqual({
        proceed: false,
        message: `because ${status}`,
        declinedByUser: false,
      });
  });
});
