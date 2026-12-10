import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  assertCallerReadPage,
  callerCallScope,
  callerGateFailure,
} from '../src/features/cloud-bridge/callerGate';
import { CallerToolCustodyError } from '../src/features/cloud-bridge/callerToolCustody';
import { observationOwnedByContext } from '../src/features/browser-tools/documentBridge';

const call = (name: string) => ({ function: { name, arguments: '{}' } });
const context = { tabId: 7, windowId: 2, url: 'https://careers.example.com/en/sites/CX_1' };

function stubTab(tab: Record<string, unknown> | undefined): void {
  vi.stubGlobal('chrome', {
    i18n: { getMessage: (key: string) => key },
    tabs: { get: vi.fn(async () => tab ?? Promise.reject(new Error('No tab'))) },
  });
}

afterEach(() => vi.unstubAllGlobals());

describe('which bar a caller call is held to', () => {
  it('holds only the page read to the read bar', () => {
    expect(callerCallScope(call('browser_read_page'))).toBe('read');
    for (const name of ['browser_task', 'browser_fill_form', 'browser_search_history', 'other'])
      expect(callerCallScope(call(name))).toBe('act');
    expect(callerCallScope(undefined)).toBe('act');
  });
});

describe('reading the original tab after the address moved', () => {
  it('follows the same tab, window and origin, and stops at anything else', async () => {
    const same = { id: 7, windowId: 2 };
    stubTab({ ...same, url: `${context.url}?mode=location#results` });
    await expect(assertCallerReadPage(context, () => undefined)).resolves.toBeUndefined();

    for (const other of [
      { id: 8, windowId: 2, url: context.url },
      { id: 7, windowId: 3, url: context.url },
      { ...same, url: 'https://evil.example.net/' },
      { ...same, url: 'http://careers.example.com/en/sites/CX_1' },
    ]) {
      stubTab(other);
      await expect(assertCallerReadPage(context, () => undefined)).rejects.toThrow(
        /active page changed/,
      );
    }
    stubTab(undefined);
    await expect(assertCallerReadPage(context, () => undefined)).rejects.toThrow(
      /active page changed/,
    );
  });

  it('checks that the task is still current on both sides of the wait', async () => {
    stubTab({ id: 7, windowId: 2, url: context.url });
    const assertCurrent = vi.fn();
    await assertCallerReadPage(context, assertCurrent);
    expect(assertCurrent).toHaveBeenCalledTimes(2);
  });
});

describe('a refused browser step', () => {
  it('reaches the user in its own words, not as a failed save', () => {
    vi.stubGlobal('chrome', { i18n: { getMessage: (key: string) => key } });
    const refusal = callerGateFailure(new Error('You blocked AGI on careers.example.com.'));
    expect(refusal).toBeInstanceOf(CallerToolCustodyError);
    expect((refusal as Error).message).toBe('You blocked AGI on careers.example.com.');
    expect((refusal as CallerToolCustodyError).declinedByUser).toBe(false);
    expect((callerGateFailure('odd') as Error).message).toBe('spSiteAccessGateFallback');
  });

  it('keeps a decline as the user’s and an abort as an abort', () => {
    const declined = new CallerToolCustodyError('You declined access', { declinedByUser: true });
    expect(callerGateFailure(declined)).toBe(declined);
    const aborted = new DOMException('Cancelled', 'AbortError');
    expect(callerGateFailure(aborted)).toBe(aborted);
  });
});

describe('the observation a task saves', () => {
  const task = { ...context, documentId: 'document-1' };
  const observation = {
    tabId: 7,
    url: context.url,
    documentId: 'document-1',
    formSnapshotId: '44444444-4444-4444-8444-444444444444',
  };

  it('is kept for the document the task was admitted on', () => {
    expect(observationOwnedByContext(observation, task)).toBe(observation);
  });

  it('is left out when the page moved its address, changed document or was never identified', () => {
    expect(
      observationOwnedByContext({ ...observation, url: `${context.url}?mode=location` }, task),
    ).toBeNull();
    expect(
      observationOwnedByContext({ ...observation, documentId: 'document-2' }, task),
    ).toBeNull();
    expect(observationOwnedByContext(observation, { ...context })).toBeNull();
    expect(observationOwnedByContext(undefined, task)).toBeNull();
    expect(observationOwnedByContext(observation, undefined)).toBeNull();
  });
});
