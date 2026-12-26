import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SERVICE_NOTICES_PATH, type ServiceNotice } from '@agiworkforce/cloud-contracts';

import LoginError from '@/app/login/error';
import { CONTACT_EMAIL } from '@/lib/legal-constants';
import SignupError from './error';

const mocks = vi.hoisted(() => ({ useAuth: vi.fn() }));
vi.mock('@clerk/nextjs', () => ({
  useAuth: () => mocks.useAuth(),
}));

const INCIDENT: ServiceNotice = {
  id: 'incident:product',
  kind: 'incident',
  tone: 'danger',
  scope: 'product',
  message: 'Some requests may fail right now. We are working on it.',
  href: '/status',
  linkLabel: 'Status',
};

const OUTAGE_TITLE = 'We are having a problem right now';
const PLAIN_TITLE = 'Something went wrong';
const PLAIN_TEXT = "This page didn't load. Try again.";

function stubNotices(answer: () => Promise<Response>) {
  const fetchMock = vi.fn((_path: string) => answer());
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

function signedIn(isSignedIn: boolean) {
  mocks.useAuth.mockReturnValue({ isLoaded: true, isSignedIn, getToken: async () => null });
}

describe.each([
  ['sign-up', SignupError],
  ['log-in', LoginError],
])('the %s error screen', (_name, ErrorScreen) => {
  const retry = vi.fn();

  function show() {
    return render(<ErrorScreen error={new Error('database unavailable')} retry={retry} />);
  }

  beforeEach(() => {
    retry.mockReset();
    signedIn(true);
  });

  it('says it is our problem and links to the status page while an incident is open', async () => {
    const fetchMock = stubNotices(async () => Response.json({ notices: [INCIDENT] }));
    show();

    expect(await screen.findByRole('heading', { name: OUTAGE_TITLE })).toBeVisible();
    expect(screen.getByRole('link', { name: 'status page' })).toHaveAttribute('href', '/status');
    expect(screen.getByText(/You are signed in, but we cannot open your account/)).toBeVisible();
    expect(screen.queryByText(PLAIN_TEXT)).toBeNull();
    expect(fetchMock.mock.calls[0]?.[0]).toBe(SERVICE_NOTICES_PATH);
  });

  it('does not say a visitor is signed in when they are not', async () => {
    signedIn(false);
    stubNotices(async () => Response.json({ notices: [INCIDENT] }));
    const { container } = show();

    expect(await screen.findByRole('heading', { name: OUTAGE_TITLE })).toBeVisible();
    expect(container).not.toHaveTextContent(/signed in|sign up again/i);
  });

  it.each<[string, () => Promise<Response>]>([
    ['cannot be reached', async () => Promise.reject(new TypeError('Failed to fetch'))],
    ['answers with an error', async () => new Response(null, { status: 503 })],
    ['answers with something else', async () => new Response('<html>')],
    ['never answers', () => new Promise<Response>(() => undefined)],
    ['lists nothing', async () => Response.json({ notices: [] })],
    [
      'lists only a billing incident',
      async () =>
        Response.json({ notices: [{ ...INCIDENT, id: 'incident:billing', scope: 'billing' }] }),
    ],
    [
      'lists an incident that is over',
      async () =>
        Response.json({ notices: [{ ...INCIDENT, id: 'restored:product', tone: 'warning' }] }),
    ],
  ])('claims no outage when the notice read %s', async (_case, answer) => {
    stubNotices(answer);
    const { container } = show();
    await settle();

    expect(screen.getByRole('heading', { name: PLAIN_TITLE })).toBeVisible();
    expect(screen.getByText(PLAIN_TEXT)).toBeVisible();
    expect(container).not.toHaveTextContent(/nothing is lost|signed in|having a problem/i);
    expect(screen.getByRole('link', { name: CONTACT_EMAIL })).toHaveAttribute(
      'href',
      `mailto:${CONTACT_EMAIL}`,
    );
  });

  it('asks the server again on Try Again', async () => {
    stubNotices(async () => Response.json({ notices: [] }));
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
