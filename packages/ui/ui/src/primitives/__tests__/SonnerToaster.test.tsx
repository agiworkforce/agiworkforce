import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { toast } from 'sonner';
import { SonnerToaster } from '../SonnerToaster';

describe('SonnerToaster', () => {
  it('renders without crashing', () => {
    const { container } = render(<SonnerToaster theme="dark" />);
    expect(container).toBeTruthy();
  });

  it('renders an active toast with the injected theme applied', async () => {
    const { findByText, container } = render(<SonnerToaster theme="dark" />);
    toast('Hello from sonner');
    expect(await findByText('Hello from sonner')).toBeTruthy();
    expect(
      container.querySelector('[data-sonner-toaster]')?.getAttribute('data-sonner-theme'),
    ).toBe('dark');
  });

  it('keeps a toast clickable while a modal dialog turns pointer events off on the page', async () => {
    const { findByText } = render(<SonnerToaster theme="dark" />);
    toast('Disconnected here');
    const toastElement = (await findByText('Disconnected here')).closest('[data-sonner-toast]');
    expect(toastElement?.classList.contains('pointer-events-auto')).toBe(true);
  });

  it('keeps the close button round where the page makes buttons tall for a finger', async () => {
    const { findByText } = render(<SonnerToaster theme="light" closeButton />);
    toast('Copied for you');
    const card = (await findByText('Copied for you')).closest('[data-sonner-toast]');
    expect(card?.querySelector('[data-close-button]')?.classList.contains('min-h-0!')).toBe(true);
  });

  it('draws an error as a card in the font of the page, with only its icon in red', async () => {
    const { findByText, container } = render(<SonnerToaster theme="light" />);
    toast.error('This conversation is unavailable.');
    const toastElement = (await findByText('This conversation is unavailable.')).closest(
      '[data-sonner-toast]',
    );
    const list = container.querySelector<HTMLElement>('[data-sonner-toaster]');
    expect(list?.style.fontFamily).toBe('inherit');
    expect(list?.style.getPropertyValue('--normal-bg')).toBe('hsl(var(--card))');
    expect(list?.style.getPropertyValue('--normal-border')).toBe('hsl(var(--border))');
    expect(toastElement?.getAttribute('data-rich-colors')).not.toBe('true');
    expect(toastElement?.className).toContain('[&_[data-icon]]:text-[color:var(--danger-text)]');
  });
});
