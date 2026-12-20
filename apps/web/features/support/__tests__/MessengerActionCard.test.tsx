import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SupportOfferedAction } from '@agiworkforce/cloud-contracts/support';
import { MessengerActionCard } from '../components/MessengerActionCard';

type CsrfModule = typeof import('@/lib/client/csrf');

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: (headers: Record<string, string> = {}) => Promise.resolve(headers),
}));

const ACTION: SupportOfferedAction = {
  proposalId: '0b9c6f1e-7a57-4c55-9a57-3d7e2a1f0c11',
  actionId: 'refund.file',
  title: 'Refund your last payment',
  summary: 'Refunds the payment for this period to the card it came from.',
  effects: ['Your plan ends at once.', 'This cannot be undone.'],
  facts: [{ label: 'Refund', value: 'Server-formatted amount' }],
  reversible: false,
  expiresAt: null,
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderCard(onAskAgain = vi.fn()) {
  render(
    <MessengerActionCard
      action={ACTION}
      conversationId="conv-1"
      signedIn
      withStepUp={null}
      onAskAgain={onAskAgain}
    />,
  );
  return onAskAgain;
}

describe('MessengerActionCard', () => {
  it('asks the server for a fresh confirmation, then asks once more before an irreversible change runs', async () => {
    const calls: { url: string; body: unknown }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : null });
        if (url === '/api/support/actions/issue') {
          return json({
            proposal: { ...ACTION, facts: ACTION.facts, confirmationToken: 'single-use-token' },
          });
        }
        return json({
          outcome: 'success',
          result: { kind: 'completed', message: 'Refund filed.' },
        });
      }),
    );
    renderCard();
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Review and confirm' }));
    await user.click(await screen.findByRole('button', { name: `Confirm: ${ACTION.title}` }));
    expect(calls.map((call) => call.url)).toEqual(['/api/support/actions/issue']);
    expect(calls[0]?.body).toEqual({
      conversationId: 'conv-1',
      proposalId: ACTION.proposalId,
    });

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('This cannot be undone.');
    await user.click(screen.getByRole('button', { name: ACTION.title }));

    // The thread's event carries the outcome; the card only settles, so it is said once.
    expect(await screen.findByText('Done')).toBeInTheDocument();
    expect(screen.queryByText('Refund filed.')).not.toBeInTheDocument();
    expect(calls.at(-1)).toEqual({
      url: '/api/support/actions/confirm',
      body: { proposalId: ACTION.proposalId, confirmationToken: 'single-use-token' },
    });
  });

  it('when the offer is spent says so and offers to ask again, never retrying the old token', async () => {
    const fetchMock = vi.fn(async () =>
      json(
        { code: 'SUPPORT_ACTION_PROPOSAL_SPENT', message: 'That offer is no longer valid.' },
        410,
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const onAskAgain = renderCard();
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Review and confirm' }));
    expect(await screen.findByText('That offer is no longer valid.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ask again' }));
    expect(onAskAgain).toHaveBeenCalledWith(ACTION.title);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('shows the control a refusal names, such as Billing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        json(
          {
            code: 'SUPPORT_ACTION_UNAVAILABLE',
            message: 'Change this from Billing.',
            control: { label: 'Open Billing', href: '/settings/billing' },
          },
          409,
        ),
      ),
    );
    renderCard();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Review and confirm' }));
    expect(await screen.findByRole('link', { name: 'Open Billing' })).toHaveAttribute(
      'href',
      '/settings/billing',
    );
  });
});
