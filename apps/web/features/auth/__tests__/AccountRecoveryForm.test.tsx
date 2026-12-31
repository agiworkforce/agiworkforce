import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: async (headers: Record<string, string>) => headers,
}));

import { MAX_TICKET_MESSAGE_CHARS } from '@agiworkforce/cloud-contracts/support';
import RecoverPage from '@/app/recover/page';
import { SERVICE_NOTICES_PATH } from '@agiworkforce/cloud-contracts';
import { CONTACT_EMAIL } from '@/lib/legal-constants';
import { AccountRecoveryForm } from '../AccountRecoveryForm';
type CsrfModule = typeof import('@/lib/client/csrf');

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('the account recovery confirmation', () => {
  it('promises no email to the reply address, since none is sent', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 202 })),
    );
    render(<AccountRecoveryForm initialLoss="password" emailDeliverable />);

    fireEvent.change(screen.getByLabelText('Email address on the account'), {
      target: { value: 'owner@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Anything that shows the account is yours'), {
      target: { value: 'Signed up in spring on the Premium plan.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Request recovery' }));

    const confirmation = await screen.findByRole('status');
    expect(confirmation.textContent).toContain(
      'Accounts with Advanced Account Security need a recovery key.',
    );
    expect(confirmation.textContent).not.toMatch(/receipt/i);
    expect(confirmation.textContent).not.toMatch(/on its way/i);
  });
});

describe('what stops an account recovery request', () => {
  const ACCOUNT = 'Email address on the account';
  const DETAILS = 'Anything that shows the account is yours';

  function fill(account: string) {
    render(<AccountRecoveryForm initialLoss="password" emailDeliverable />);
    fireEvent.change(screen.getByLabelText(ACCOUNT), { target: { value: account } });
    fireEvent.change(screen.getByLabelText(DETAILS), { target: { value: 'Signed up in spring.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Request recovery' }));
  }

  it('holds the details to the length the server takes', () => {
    render(<AccountRecoveryForm initialLoss="password" emailDeliverable />);
    expect(screen.getByLabelText(DETAILS)).toHaveAttribute(
      'maxlength',
      String(MAX_TICKET_MESSAGE_CHARS),
    );
  });

  it('names the address before anything is sent when it is not one', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    fill('owner at example');
    expect(screen.getByRole('alert')).toHaveTextContent('Check the email addresses');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not blame the addresses when the server fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 503 })),
    );
    fill('owner@example.com');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Your request was not sent. Try again.');
    expect(alert).not.toHaveTextContent(/email address/i);
  });
});

describe('what a recovery request is told once it is sent', () => {
  async function requestFromThePage(notices: unknown[] = []) {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string) =>
        path === SERVICE_NOTICES_PATH
          ? Response.json({ notices })
          : new Response('{}', { status: 202 }),
      ),
    );
    render(await RecoverPage({ searchParams: Promise.resolve({}) }));
    fireEvent.change(screen.getByLabelText('Email address on the account'), {
      target: { value: 'owner@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Anything that shows the account is yours'), {
      target: { value: 'Signed up in spring.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Request recovery' }));
  }

  it('promises no email from a deployment that cannot send one, and gives an address', async () => {
    vi.stubEnv('RESEND_API_KEY', '');
    await requestFromThePage();

    const confirmation = await screen.findByRole('status');
    expect(confirmation).toHaveTextContent(
      'Accounts with Advanced Account Security need a recovery key.',
    );
    expect(confirmation).not.toHaveTextContent(/replies to the address|owner is told|on its way/i);
    expect(screen.getByRole('link', { name: CONTACT_EMAIL })).toBeVisible();
  });

  it('keeps the promise of a reply where email is on', async () => {
    vi.stubEnv('RESEND_API_KEY', 'test-key');
    await requestFromThePage();

    expect(await screen.findByRole('status')).toHaveTextContent(
      'A person will check that the account is yours',
    );
  });

  it('does not say it is recorded during an incident, and keeps the words', async () => {
    await requestFromThePage([
      {
        id: 'incident:product',
        kind: 'incident',
        tone: 'danger',
        scope: 'product',
        message: 'Some requests may fail right now. We are working on it.',
        href: '/status',
        linkLabel: 'Status',
      },
    ]);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Your request may not have been saved. Write to');
    expect(alert).toHaveTextContent(CONTACT_EMAIL);
    expect(screen.getByLabelText('Anything that shows the account is yours')).toHaveValue(
      'Signed up in spring.',
    );
    expect(
      screen.queryByText(/Accounts with Advanced Account Security need a recovery key\./),
    ).toBeNull();
  });
});
