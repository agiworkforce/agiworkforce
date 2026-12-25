import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { clearCsrfToken } from '@/lib/client/csrf';
import { SuspensionAppeal } from '../SuspensionAppeal';

const APPEAL_PATH = '/api/support/appeal';
const EMAIL_LABEL = 'Email address of the suspended account';
const REASON_LABEL = 'Why should the suspension be lifted?';

type Answer = () => Response;
let reads: Answer[];
let submits: Answer[];
let submitted: Array<Record<string, unknown>>;

const refusal = (status: number, error: Record<string, unknown>): Answer => {
  return () => Response.json({ error }, { status });
};

beforeEach(() => {
  reads = [];
  submits = [];
  submitted = [];
  clearCsrfToken();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init?: RequestInit) => {
      if (path !== APPEAL_PATH) return Response.json({ token: 'token', expiresIn: 3_600_000 });
      if (init?.method !== 'POST')
        return (reads.shift() ?? (() => Response.json({ appeal: null })))();
      submitted.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      return submits.shift()!();
    }),
  );
});

afterEach(() => vi.unstubAllGlobals());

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

    expect(await screen.findByText(/your appeal is recorded/)).toBeVisible();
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
    render(<SuspensionAppeal signedIn={false} />);
    await user.type(screen.getByLabelText(EMAIL_LABEL), 'owner@example.com');
    await user.type(screen.getByLabelText(REASON_LABEL), 'It was not me.');
    await user.click(screen.getByRole('button', { name: 'Submit appeal' }));

    expect(await screen.findByText(/your appeal is recorded/)).toBeVisible();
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
