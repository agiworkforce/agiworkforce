import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type CsrfModule = typeof import('@/lib/client/csrf');
type SnapshotModule = typeof import('@/lib/identity/useSessionSnapshot');

const session = vi.hoisted(() => ({
  userId: 'user-1',
  sessionId: 'session-1',
  isCurrent: () => true,
  getToken: async () => 'token',
}));
vi.mock('@/lib/identity/useSessionSnapshot', async (importOriginal) => ({
  ...(await importOriginal<SnapshotModule>()),
  useSessionSnapshot: () => () => session,
}));
vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: async () => ({ 'x-csrf-token': 'csrf' }),
}));

import { OpenTakeoverNotice } from '../OpenTakeoverNotice';

const OPEN = {
  responseId: 'response-1',
  trigger: 'impossible_travel',
  openedAt: '2026-12-28T09:30:00.000Z',
  passwordResetRequired: true,
  supportPath: '/support',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const request = vi.fn<(method: string, body: unknown) => Response>();

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init?: RequestInit) =>
      request(init?.method ?? 'GET', init?.body ? JSON.parse(String(init.body)) : null),
    ),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  request.mockReset();
});

function answer(read: Response, close?: Response) {
  request.mockImplementation((method) => (method === 'GET' ? read : close!));
}

async function confirmIt() {
  fireEvent.click(await screen.findByRole('button', { name: 'This is me' }));
  expect(request).toHaveBeenCalledTimes(1);
  fireEvent.click(await screen.findByRole('button', { name: 'Yes, this is me' }));
}

describe('OpenTakeoverNotice', () => {
  it('shows nothing when no answer to a takeover is open', async () => {
    answer(json({ response: null }));
    const { container } = render(<OpenTakeoverNotice />);
    await waitFor(() => expect(request).toHaveBeenCalled());
    expect(container.textContent).toBe('');
  });

  it('closes the open one after a confirmation, and says what that did', async () => {
    answer(json({ response: OPEN }), json({ status: 'resolved', outstanding: [] }));
    render(<OpenTakeoverNotice />);

    await confirmIt();

    expect((await screen.findByRole('status')).textContent).toContain(
      'Notice closed. Every other device is signed out.',
    );
    expect(request).toHaveBeenLastCalledWith('PATCH', { responseId: 'response-1' });
    expect(screen.queryByRole('button', { name: 'This is me' })).toBeNull();
  });

  it.each([
    ['fresh_authentication', 'sign in again'],
    ['other_sessions_ended', 'could not be signed out'],
  ])('stays open and says what is missing for %s', async (step, words) => {
    answer(json({ response: OPEN }), json({ status: 'outstanding', outstanding: [step] }, 409));
    render(<OpenTakeoverNotice />);

    await confirmIt();

    expect((await screen.findByRole('alert')).textContent).toContain(words);
    expect(screen.getByRole('button', { name: 'This is me' })).toBeTruthy();
  });

  it('says so when it cannot be read', async () => {
    answer(json({}, 500));
    render(<OpenTakeoverNotice />);
    expect((await screen.findByRole('status')).textContent).toContain('couldn’t check');
  });
});
