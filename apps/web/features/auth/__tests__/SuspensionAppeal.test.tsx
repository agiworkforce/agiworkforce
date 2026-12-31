import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SERVICE_NOTICES_PATH } from '@agiworkforce/cloud-contracts';
import AppealPage from '@/app/appeal/page';
import { clearCsrfToken } from '@/lib/client/csrf';
import { CONTACT_EMAIL } from '@/lib/legal-constants';
import { SuspensionAppeal } from '../SuspensionAppeal';

const APPEAL_PATH = '/api/support/appeal';
const EMAIL_PROMISE = /on its way|replies (come )?to the/i;
const EMAIL_LABEL = 'Email address of the suspended account';
const REASON_LABEL = 'Why should the suspension be lifted?';

const OPEN_INCIDENT = {
  id: 'incident:product',
  kind: 'incident',
  tone: 'danger',
  scope: 'product',
  message: 'Some requests may fail right now. We are working on it.',
  href: '/status',
  linkLabel: 'Status',
};

type Answer = () => Response;
let reads: Answer[];
let submits: Answer[];
let submitted: Array<Record<string, unknown>>;
let incidentOpen: boolean;

const refusal = (status: number, error: Record<string, unknown>): Answer => {
  return () => Response.json({ error }, { status });
};

beforeEach(() => {
  reads = [];
  submits = [];
  submitted = [];
  incidentOpen = false;
  clearCsrfToken();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init?: RequestInit) => {
      if (path === SERVICE_NOTICES_PATH) {
        return Response.json({ notices: incidentOpen ? [OPEN_INCIDENT] : [] });
      }
      if (path !== APPEAL_PATH) return Response.json({ token: 'token', expiresIn: 3_600_000 });
      if (init?.method !== 'POST')
        return (reads.shift() ?? (() => Response.json({ appeal: null })))();
      submitted.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      return submits.shift()!();
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('an appeal whose session has ended', () => {
  it('asks for the address, keeps the words and sends both', async () => {
    const user = userEvent.setup();
    submits = [
      refusal(400, {
        code: 'VALIDATION_ERROR',
        message: 'Enter the email address of the suspended account.',
        details: { reason: 'contact_email_required' },
      }),
      () => Response.json({ received: true }, { status: 202 }),
    ];
    render(<SuspensionAppeal signedIn />);
    await user.type(await screen.findByLabelText(REASON_LABEL), 'It was not me.');
    expect(screen.queryByLabelText(EMAIL_LABEL)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Submit appeal' }));

    await user.type(await screen.findByLabelText(EMAIL_LABEL), 'owner@example.com');
    expect(screen.getByLabelText(REASON_LABEL)).toHaveValue('It was not me.');
    await user.click(screen.getByRole('button', { name: 'Submit appeal' }));

    const received = await screen.findByText(
      /If the address has a suspended account, we got your appeal\. Sign in again to read replies\./,
    );
    expect(received).toHaveTextContent('Sign in again to read replies.');
    expect(received).not.toHaveTextContent(EMAIL_PROMISE);
    expect(submitted.at(-1)).toEqual({ message: 'It was not me.', email: 'owner@example.com' });
  });

  it('offers the form with the address when the session had ended before it opened', async () => {
    reads = [refusal(401, { code: 'UNAUTHORIZED', message: 'Unauthorized' })];
    render(<SuspensionAppeal signedIn />);

    expect(await screen.findByLabelText(EMAIL_LABEL)).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('mints a new token once when the held one belonged to the ended session', async () => {
    const user = userEvent.setup();
    submits = [
      () =>
        Response.json(
          { error: 'Invalid or missing CSRF token', code: 'CSRF_VALIDATION_FAILED' },
          { status: 403 },
        ),
      () => Response.json({ received: true }, { status: 202 }),
    ];
    render(<SuspensionAppeal signedIn={false} emailDeliverable />);
    await user.type(screen.getByLabelText(EMAIL_LABEL), 'owner@example.com');
    await user.type(screen.getByLabelText(REASON_LABEL), 'It was not me.');
    await user.click(screen.getByRole('button', { name: 'Submit appeal' }));

    expect(
      await screen.findByText(/If the address has a suspended account, we got your appeal\./),
    ).toBeVisible();
    expect(submitted).toHaveLength(2);
  });
});

describe('an earlier appeal that cannot be read', () => {
  it('still takes an appeal and offers to read again', async () => {
    const user = userEvent.setup();
    reads = [refusal(503, { code: 'SERVICE_UNAVAILABLE', message: 'Service unavailable' })];
    render(<SuspensionAppeal signedIn />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong on our side');
    expect(screen.getByLabelText(REASON_LABEL)).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(screen.getByLabelText(REASON_LABEL)).toBeVisible();
  });
});

describe('what a signed-out appeal is told once it is sent', () => {
  async function appealFromThePage() {
    const user = userEvent.setup();
    submits = [() => Response.json({ received: true }, { status: 202 })];
    render(<AppealPage />);
    await user.type(screen.getByLabelText(EMAIL_LABEL), 'owner@example.com');
    await user.type(screen.getByLabelText(REASON_LABEL), 'It was not me.');
    await user.click(screen.getByRole('button', { name: 'Submit appeal' }));
  }

  it('promises no email from a deployment that cannot send one, and gives an address', async () => {
    vi.stubEnv('RESEND_API_KEY', '');
    await appealFromThePage();

    const received = await screen.findByRole('status');
    expect(received).toHaveTextContent(
      'If the address has a suspended account, we got your appeal.',
    );
    expect(received).not.toHaveTextContent(EMAIL_PROMISE);
    expect(screen.getByRole('link', { name: CONTACT_EMAIL })).toBeVisible();
  });

  it('keeps the promise of a receipt where email is on', async () => {
    vi.stubEnv('RESEND_API_KEY', 'test-key');
    await appealFromThePage();

    expect(await screen.findByRole('status')).toHaveTextContent(
      "If the address has a suspended account, we got your appeal. We'll reply there.",
    );
  });

  it('does not say it is recorded during an incident, and keeps the words', async () => {
    incidentOpen = true;
    await appealFromThePage();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Your appeal may not have been saved. Write to');
    expect(alert).toHaveTextContent(CONTACT_EMAIL);
    expect(screen.getByLabelText(REASON_LABEL)).toHaveValue('It was not me.');
    expect(
      screen.queryByText(
        /If the address has a suspended account, we got your appeal\. Sign in again to read replies\./,
      ),
    ).toBeNull();
  });
});
