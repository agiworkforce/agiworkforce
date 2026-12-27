import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, it, vi } from 'vitest';

const provider = vi.hoisted(() => vi.fn());

vi.mock('@clerk/nextjs', () => ({
  ClerkProvider: ({ children, ...props }: { children: ReactNode }) => {
    provider(props);
    return children;
  },
}));

import BrowserIdentityProvider from '../Provider';

it('has the identity SDK report a request made offline instead of answering it with nothing', () => {
  render(<BrowserIdentityProvider>page</BrowserIdentityProvider>);

  expect(provider).toHaveBeenCalledWith(
    expect.objectContaining({ experimental: { rethrowOfflineNetworkErrors: true } }),
  );
});
