import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: async (headers: Record<string, string>) => headers,
}));

import { AccountRecoveryForm } from '../AccountRecoveryForm';
type CsrfModule = typeof import('@/lib/client/csrf');

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the account recovery confirmation', () => {
  it('promises no email to the reply address, since none is sent', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 202 })),
    );
    render(<AccountRecoveryForm initialLoss="password" />);

    fireEvent.change(screen.getByLabelText('Email address on the account'), {
      target: { value: 'owner@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Anything that shows the account is yours'), {
      target: { value: 'Signed up in spring on the Premium plan.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Request recovery' }));

    const confirmation = await screen.findByRole('status');
    expect(confirmation.textContent).toContain('your request is recorded');
    expect(confirmation.textContent).not.toMatch(/receipt/i);
    expect(confirmation.textContent).not.toMatch(/on its way/i);
  });
});
