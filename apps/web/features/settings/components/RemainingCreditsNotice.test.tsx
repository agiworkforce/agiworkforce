// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { RemainingCreditsNotice } from './RemainingCreditsNotice';

const answerWith = (answer: () => Promise<Response>) => vi.stubGlobal('fetch', vi.fn(answer));
const note = () => screen.getByTestId('delete-account-credits-note');

describe('the credits an account loses when it is deleted', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('says that credits are lost while the balance is being read', () => {
    answerWith(() => new Promise(() => undefined));
    render(<RemainingCreditsNotice />);
    expect(note()).toHaveAttribute('aria-busy', 'true');
    expect(note()).toHaveTextContent('Any credits you bought end with your account');
    expect(note()).toHaveTextContent('Reading your balance');
  });

  it.each([
    ['refused', async () => new Response('{}', { status: 503 })],
    ['not a number', async () => Response.json({ available_microusd: 'unknown' })],
    ['unreachable', async () => Promise.reject(new Error('offline'))],
  ])('keeps the sentence when the balance is %s', async (_how, answer) => {
    answerWith(answer);
    render(<RemainingCreditsNotice />);
    await waitFor(() => expect(note()).toHaveAttribute('aria-busy', 'false'));
    expect(note()).toHaveTextContent(
      /^Any credits you bought end with your account and cannot be brought back\.$/,
    );
  });

  it('names what is left', async () => {
    answerWith(async () => Response.json({ available_microusd: 1_500_000 }));
    render(<RemainingCreditsNotice />);
    await waitFor(() => expect(note()).toHaveTextContent('You have 300 credits left.'));
  });

  it('says nothing when there are none', async () => {
    answerWith(async () => Response.json({ available_microusd: 0 }));
    const { container } = render(<RemainingCreditsNotice />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});
