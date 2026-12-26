import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  usePathname: () => '/chat',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

import ErrorPage from '@/app/error';
import { ChatFailureNotice } from '@/features/chat/components/ChatFailureNotice';

const missingPart = Object.assign(new Error('Failed to load chunk /_next/static/chunks/a.js'), {
  name: 'ChunkLoadError',
});

describe('an open tab whose page parts a newer version replaced', () => {
  const reload = vi.fn();
  const originalLocation = window.location;

  beforeEach(() => {
    reload.mockReset();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...originalLocation, href: originalLocation.href, reload },
    });
  });

  afterEach(() => {
    Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
  });

  it('asks for a reload in chat, because trying again cannot work', () => {
    const onRetry = vi.fn();
    render(<ChatFailureNotice error={missingPart} onRetry={onRetry} />);

    expect(screen.getByRole('alert')).toHaveTextContent('AGI was updated');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Reload page' }));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(onRetry).not.toHaveBeenCalled();
  });

  it('asks for a reload on every other page', () => {
    const retry = vi.fn();
    render(<ErrorPage error={missingPart} retry={retry} />);

    fireEvent.click(screen.getByRole('button', { name: 'Reload page' }));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(retry).not.toHaveBeenCalled();
  });

  it('still offers to try again for any other failure', () => {
    const onRetry = vi.fn();
    render(<ChatFailureNotice error={new Error('bad markdown')} onRetry={onRetry} />);

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();
  });
});
