import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getMessengerState,
  resetMessengerStateForTests,
} from '@/features/support/lib/messenger-store';
import { ArticleSupportCards } from './ArticleSupportCards';

type EmbeddedPageModule = typeof import('@shared/components/layout/EmbeddedPage');

const embedded = vi.hoisted(() => ({ value: false }));
vi.mock('@shared/components/layout/EmbeddedPage', async (importOriginal) => ({
  ...(await importOriginal<EmbeddedPageModule>()),
  useEmbeddedPage: () => embedded.value,
}));

afterEach(() => {
  embedded.value = false;
  resetMessengerStateForTests();
});

describe('help article support and related cards', () => {
  it('offers Message support first, then links the support and contact pages', () => {
    render(<ArticleSupportCards related={[]} />);

    const section = screen.getByRole('region', { name: 'Need more help?' });
    const links = within(section).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/support',
      '/support',
      '/contact',
    ]);
    expect(links[0]).toHaveTextContent('Message support');
  });

  it('opens the messenger in place from Message support, as Get help does', async () => {
    render(<ArticleSupportCards related={[]} />);
    await userEvent.setup().click(screen.getByRole('link', { name: /message support/i }));
    expect(getMessengerState()).toMatchObject({
      open: true,
      view: { kind: 'conversation', conversationId: null },
    });
  });

  it('leaves Message support out of the phone app\u2019s embedded help, which has no messenger', () => {
    embedded.value = true;
    render(<ArticleSupportCards related={[]} />);
    expect(screen.queryByRole('link', { name: /message support/i })).not.toBeInTheDocument();
  });

  it('lists the related articles it is given, in order, as links', () => {
    render(
      <ArticleSupportCards
        related={[
          { href: '/help/a', title: 'First article' },
          { href: '/help/b', title: 'Second article' },
          { href: '/help/c', title: 'Third article' },
        ]}
      />,
    );

    const section = screen.getByRole('region', { name: 'Related articles' });
    const links = within(section).getAllByRole('link');
    expect(links.map((link) => [link.getAttribute('href'), link.textContent])).toEqual([
      ['/help/a', 'First article'],
      ['/help/b', 'Second article'],
      ['/help/c', 'Third article'],
    ]);
  });

  it('omits the related heading when the article has no siblings', () => {
    render(<ArticleSupportCards related={[]} />);

    expect(screen.queryByRole('heading', { name: 'Related articles' })).not.toBeInTheDocument();
  });
});
