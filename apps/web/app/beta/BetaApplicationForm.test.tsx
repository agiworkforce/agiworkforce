import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

type CsrfModule = typeof import('@/lib/client/csrf');
vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: async (headers: Record<string, string>) => headers,
}));

import ContactPage from '../contact/page';
import { BetaApplicationForm } from './BetaApplicationForm';

afterEach(() => vi.unstubAllGlobals());

function apply(answer: Response) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => answer),
  );
  render(<BetaApplicationForm />);
  fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Ada' } });
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ada@example.com' } });
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Student' } });
  fireEvent.click(screen.getAllByRole('checkbox')[0]!);
  fireEvent.submit(screen.getByRole('button', { name: /apply|send|submit/i }).closest('form')!);
}

describe('what the application asks for', () => {
  it('asks for no Discord name, because the contact page says there is no Discord', () => {
    render(<ContactPage />);
    expect(document.body).toHaveTextContent(/do not run a forum, a Discord/);
    cleanup();
    const { container } = render(<BetaApplicationForm />);
    expect(container).not.toHaveTextContent(/discord/i);
    expect(container.querySelector('[name*="discord" i]')).toBeNull();
  });
});

describe('a refused beta application', () => {
  it.each([
    ['an error object', { error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } }],
    ['a plain error', { error: 'Internal server error' }],
  ])('shows the sentence of %s', async (_kind, body) => {
    apply(Response.json(body, { status: 500 }));
    expect(await screen.findByText('Internal server error')).toBeVisible();
  });

  it('says nothing was stored when the answer holds no sentence', async () => {
    apply(new Response('<html></html>', { status: 502 }));
    expect(await screen.findByText(/nothing was stored/)).toBeVisible();
  });
});
