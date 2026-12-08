import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { buildModelHistory } from '@/features/chat/lib/model-history';
import { useChatStore } from '@shared/stores/web-chat-store';

import {
  AD,
  DECISION_ID,
  FakeIntersectionObserver,
  MESSAGE_ID,
  Thread,
  installRoutes,
  patchMessage,
  resetAdsState,
  seedChat,
  setAdsFlag,
} from './ads-test-kit';

vi.mock('@/lib/client/csrf', () => ({
  addCsrfHeaders: async (headers: HeadersInit = {}) => ({ ...headers, 'x-csrf-token': 'test' }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

beforeEach(() => {
  FakeIntersectionObserver.install();
  resetAdsState();
  window.localStorage.clear();
  window.sessionStorage.clear();
  setAdsFlag('true');
  seedChat();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('an ad never enters the transcript (README section 3)', () => {
  it('leaves the message, the chat store and the next request without a trace of the ad', async () => {
    installRoutes();
    render(<Thread />);
    patchMessage(MESSAGE_ID, { isStreaming: false, metadata: { researchOffer: false } });
    const before = structuredClone(useChatStore.getState().messages);

    await screen.findByTestId('sponsored-card');

    const after = useChatStore.getState().messages;
    expect(after).toEqual(before);
    expect(after.find((message) => message.id === MESSAGE_ID)?.metadata).toEqual({
      researchOffer: false,
    });

    // The only way message-derived data reaches a completions request is the model history.
    const nextRequest = JSON.stringify({
      messages: buildModelHistory(useChatStore.getState().messages),
    });
    for (const secret of [AD.id, AD.title, AD.advertiser, AD.body, DECISION_ID]) {
      expect(nextRequest).not.toContain(secret);
    }
    expect(JSON.stringify(useChatStore.getState())).not.toContain(AD.title);
  });

  it('writes nothing to web storage or cookies through showing, hiding, reporting and clicking', async () => {
    installRoutes();
    render(<Thread />);
    patchMessage(MESSAGE_ID, { isStreaming: false });
    // The chat store persists its own state, so what must not change is measured from here.
    const stored = () => ({
      local: { ...window.localStorage },
      session: { ...window.sessionStorage },
      cookie: document.cookie,
    });
    const before = stored();

    await screen.findByTestId('sponsored-card');
    fireEvent.click(screen.getByRole('button', { name: 'Ad options' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Hide ad' }));
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ad options' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Report ad' }));
    fireEvent.click(screen.getByRole('button', { name: "It's misleading" }));
    await screen.findByText("Thanks, we'll review this ad.");

    expect(stored()).toEqual(before);
    expect(JSON.stringify(stored())).not.toContain(AD.title);
    expect(JSON.stringify(stored())).not.toContain(DECISION_ID);
  });
});

const ADS_FEATURE_DIR = resolve(import.meta.dirname, '..');

function featureSources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === '__tests__' || entry.name === 'node_modules') return [];
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return featureSources(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe('the ads feature code', () => {
  it('has no persistence, no cookie and no analytics client', () => {
    const forbidden =
      /localStorage|sessionStorage|document\.cookie|indexedDB|zustand\/middleware|persist\(|posthog|trackEvent|product-analytics|analytics/i;
    const code = (file: string) =>
      readFileSync(file, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '');
    const offenders = featureSources(ADS_FEATURE_DIR).filter((file) => forbidden.test(code(file)));

    expect(offenders).toEqual([]);
  });
});
