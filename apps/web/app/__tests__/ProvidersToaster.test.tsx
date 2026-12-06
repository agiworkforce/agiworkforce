import { render } from '@testing-library/react';
import { toast } from 'sonner';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/features/marketing/components/WaitlistModal', () => ({
  WaitlistModalProvider: ({ children }: { children: React.ReactNode }) => children,
}));

import Providers from '../Providers';

Object.defineProperty(window, 'matchMedia', {
  configurable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
  }),
});

describe('Providers toaster', () => {
  it('opens toasts below the 48px app header and any product notice, so they cover neither', async () => {
    const { container, findByText } = render(<Providers>{null}</Providers>);
    toast.info('Our Terms of Service were updated.');
    await findByText('Our Terms of Service were updated.');

    const toaster = container.ownerDocument.querySelector<HTMLElement>('[data-sonner-toaster]');
    expect(toaster?.getAttribute('data-y-position')).toBe('top');
    // At least 8px under the 48px header, and 8px under a product notice when one shows.
    const belowHeaderAndNotice = 'max(56px, calc(var(--agi-product-notice-bottom, 0px) + 8px))';
    expect(toaster?.style.getPropertyValue('--offset-top')).toBe(belowHeaderAndNotice);
    expect(toaster?.style.getPropertyValue('--mobile-offset-top')).toBe(belowHeaderAndNotice);
  });

  it('follows the appearance the person chose, not the operating system', async () => {
    window.localStorage.setItem('theme', 'dark');
    const { container, findByText } = render(<Providers>{null}</Providers>);
    toast.info('Project updated');
    await findByText('Project updated');

    const toaster = container.ownerDocument.querySelector<HTMLElement>('[data-sonner-toaster]');
    expect(toaster?.getAttribute('data-sonner-theme')).toBe('dark');
  });
});
