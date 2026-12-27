import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COMPANY_SITE_NAME } from '@agiworkforce/types';
import {
  SUPPORT_ACCESS_PURPOSES,
  SUPPORT_ACCESS_SCOPES,
  WORKSPACE_SUPPORT_ACCESS_STEPS,
  type WorkspaceSupportAccessEntry,
} from '@agiworkforce/cloud-contracts';

import i18n from '@/app/i18n/index';

type AuthTokenModule = typeof import('@shared/lib/get-auth-token');

vi.mock('@shared/lib/get-auth-token', async (importOriginal) => ({
  ...(await importOriginal<AuthTokenModule>()),
  getAuthToken: async () => 'token',
}));

import { WorkspaceSupportAccess } from '../WorkspaceSupportAccess';

const REASON = 'The member asked us to look at a failed import.';
const SUPPORT = `${COMPANY_SITE_NAME} support`;

function entry(
  id: string,
  step: WorkspaceSupportAccessEntry['step'],
  extra: Partial<WorkspaceSupportAccessEntry> = {},
): WorkspaceSupportAccessEntry {
  return {
    id,
    step,
    at: '2026-12-27T09:00:00.000Z',
    purpose: 'customer_consent',
    reason: REASON,
    data: ['background_jobs', 'conversations'],
    entriesRead: null,
    accessUntil: null,
    ended: false,
    endLogged: false,
    ...extra,
  };
}

const answers = vi.fn<(url: string) => { status?: number; body?: unknown }>();

function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return render(<WorkspaceSupportAccess />, { wrapper });
}

beforeEach(() => {
  answers.mockReset();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const { status = 200, body = {} } = answers(url);
      return new Response(JSON.stringify(body), { status });
    }),
  );
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await i18n.changeLanguage('en');
});

describe('support access on the audit page of a workspace', () => {
  it('says each step in words, with the purpose, the data and the reason', async () => {
    answers.mockReturnValue({
      body: {
        entries: [
          entry('5', 'refused', { purpose: null, reason: null, data: ['files'] }),
          entry('4', 'revoked'),
          entry('3', 'accessed', { data: ['background_jobs'], entriesRead: 3 }),
          entry('2', 'approved', {
            accessUntil: '2026-12-27T10:00:00.000Z',
            ended: true,
            endLogged: true,
          }),
          entry('1', 'requested'),
        ],
        nextCursor: null,
      },
    });
    show();
    const list = await screen.findByRole('list', { name: 'Support access' });
    const [refused, revoked, accessed, approved, requested] = within(list).getAllByRole('listitem');

    expect(requested).toHaveTextContent(`${SUPPORT} asked for access`);
    expect(requested).toHaveTextContent("Purpose: A member's consent");
    expect(requested).toHaveTextContent('Data: Background jobs, Chats');
    expect(requested).toHaveTextContent(`Reason: ${REASON}`);
    expect(approved).toHaveTextContent(/A second person .* approved the access until .*2026/);
    expect(approved).not.toHaveTextContent('ended by itself');
    expect(accessed).toHaveTextContent('Entries read: 3');
    expect(revoked).toHaveTextContent(`${SUPPORT} ended the access early`);
    expect(refused).toHaveTextContent('without approved access and was refused');
    expect(refused).toHaveTextContent('Data: Files');
    expect(refused).not.toHaveTextContent('Reason');
    expect(screen.queryByRole('button', { name: 'Show older' })).not.toBeInTheDocument();
  });

  it('says that an access ended once its time is over, before the log has that step', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    try {
      const accessUntil = new Date(Date.now() + 60_000).toISOString();
      const approval = (ended: boolean) => ({
        body: { entries: [entry('2', 'approved', { accessUntil, ended })], nextCursor: null },
      });
      answers.mockReturnValue(approval(false));
      show();
      const approved = await screen.findByRole('listitem');
      expect(approved).not.toHaveTextContent('ended by itself');

      answers.mockReturnValue(approval(true));
      act(() => vi.advanceTimersByTime(60_000));

      await waitFor(() => expect(approved).toHaveTextContent('The access ended by itself'));
      expect(screen.getAllByRole('listitem')).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('never calls a live access ended because the clock of this computer runs ahead', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    try {
      const accessUntil = new Date(Date.now() - 50 * 60_000).toISOString();
      answers.mockReturnValue({
        body: { entries: [entry('2', 'approved', { accessUntil })], nextCursor: null },
      });
      show();
      const approved = await screen.findByRole('listitem');
      await waitFor(() => expect(answers).toHaveBeenCalledTimes(2));
      await act(async () => vi.advanceTimersByTime(30_000));
      expect(answers).toHaveBeenCalledTimes(3);
      expect(approved).not.toHaveTextContent('ended by itself');
    } finally {
      vi.useRealTimers();
    }
  });

  it('says that nothing was asked for, instead of an empty card', async () => {
    answers.mockReturnValue({ body: { entries: [], nextCursor: null } });
    show();
    expect(screen.getByText('Loading support access…')).toBeInTheDocument();
    expect(await screen.findByText('No support access yet')).toBeInTheDocument();
  });

  it('says that it could not be read, and reads it again', async () => {
    answers.mockReturnValueOnce({ status: 500 });
    show();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Support access could not be loaded',
    );
    answers.mockReturnValue({ body: { entries: [entry('1', 'denied')], nextCursor: null } });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(`${SUPPORT} turned the request down`)).toBeInTheDocument();
  });

  it('adds the older entries, and keeps what is shown when they cannot be read', async () => {
    answers.mockReturnValueOnce({ body: { entries: [entry('2', 'denied')], nextCursor: 'older' } });
    show();
    answers.mockReturnValueOnce({ status: 500 });
    fireEvent.click(await screen.findByRole('button', { name: 'Show older' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Older entries could not be loaded');
    expect(screen.getAllByRole('listitem')).toHaveLength(1);

    answers.mockReturnValue({ body: { entries: [entry('1', 'requested')], nextCursor: null } });
    fireEvent.click(screen.getByRole('button', { name: 'Show older' }));
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(2));
    expect(answers.mock.calls.at(-1)?.[0]).toContain('cursor=older');
    expect(screen.queryByRole('button', { name: 'Show older' })).not.toBeInTheDocument();
  });

  it('shows nothing to somebody who is no owner or admin', async () => {
    answers.mockReturnValue({ status: 403 });
    const { container } = show();
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it('has words in English for every step, purpose and kind of data', () => {
    const keys = [
      ...WORKSPACE_SUPPORT_ACCESS_STEPS.map((step) => `supportAccess.steps.${step}`),
      ...SUPPORT_ACCESS_PURPOSES.map((purpose) => `supportAccess.purposes.${purpose}`),
      ...SUPPORT_ACCESS_SCOPES.map((scope) => `supportAccess.scopes.${scope}`),
    ];
    expect(keys.filter((key) => !i18n.exists(key, { ns: 'settings' }))).toEqual([]);
  });

  it('speaks the language of the person', async () => {
    answers.mockReturnValue({ body: { entries: [entry('1', 'requested')], nextCursor: null } });
    await i18n.changeLanguage('de');
    show();
    expect(
      await screen.findByText(`Der Support von ${COMPANY_SITE_NAME} hat Zugriff angefragt`),
    ).toBeInTheDocument();
    expect(screen.getByText('Daten: Hintergrundaufgaben, Chats')).toBeInTheDocument();
  });
});
