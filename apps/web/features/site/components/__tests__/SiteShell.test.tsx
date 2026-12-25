import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  FOOTER_COLUMNS,
  FOOTER_LEGAL,
  NAV_GROUPS,
} from '@/features/marketing/components/system/nav';
import { COOKIE_CONSENT_OPEN_EVENT } from '@shared/lib/cookie-consent';

const viewed = vi.hoisted(() => ({ pathname: '/' }));

vi.mock('next/navigation', () => ({
  usePathname: () => viewed.pathname,
  useRouter: () => ({ push: vi.fn() }),
}));

import { SiteFooter } from '../SiteFooter';
import { SiteHeader } from '../SiteHeader';
import { SiteMenu } from '../SiteMenu';
import { SiteNav } from '../SiteNav';
import { SitePage } from '../SitePage';

const COOKIE_PREFERENCES = { name: 'Cookie preferences' };
const SOCIAL_HOSTS = /twitter\.com|x\.com|github\.com|linkedin\.com|youtube\.com|instagram\.com/;

const hrefs = (scope: HTMLElement) =>
  within(scope)
    .getAllByRole('link')
    .map((link) => link.getAttribute('href'));

afterEach(() => {
  viewed.pathname = '/';
  vi.restoreAllMocks();
});

describe('the page frame', () => {
  it('lets the skip link move focus onto the one main of the page', () => {
    render(
      <SitePage>
        <h1>Title</h1>
      </SitePage>,
    );
    const main = screen.getByRole('main');
    expect(main).toHaveAttribute('id', 'main-content');

    main.focus();

    expect(main).toHaveFocus();
    expect(main).toHaveAttribute('tabindex', '-1');
  });
});

describe('the site footer', () => {
  it('names its columns and its legal row, and lists links only', () => {
    render(<SiteFooter />);
    const columns = screen.getByRole('navigation', { name: 'Footer' });

    expect(
      within(columns)
        .getAllByRole('heading', { level: 2 })
        .map((heading) => heading.textContent),
    ).toEqual(FOOTER_COLUMNS.map((column) => column.title));
    for (const column of FOOTER_COLUMNS) {
      expect(hrefs(within(columns).getByRole('list', { name: column.title }))).toEqual(
        column.links.map((link) => link.href),
      );
    }
    expect(hrefs(screen.getByRole('navigation', { name: 'Legal' }))).toEqual(
      FOOTER_LEGAL.map((link) => link.href),
    );
  });

  it('opens the cookie manager from a button placed after the Cookies link', () => {
    const dispatch = vi.spyOn(window, 'dispatchEvent');
    render(<SiteFooter />);
    const legal = screen.getByRole('navigation', { name: 'Legal' });
    const button = within(legal).getByRole('button', COOKIE_PREFERENCES);
    expect(button.previousElementSibling).toBe(
      within(legal).getByRole('link', { name: 'Cookies' }),
    );

    fireEvent.click(button);

    expect(dispatch.mock.calls.map(([event]) => event.type)).toContain(COOKIE_CONSENT_OPEN_EVENT);
  });

  it('keeps the legal row and the cookie control when it is condensed', () => {
    render(<SiteFooter condensed />);
    expect(screen.queryByRole('navigation', { name: 'Footer' })).not.toBeInTheDocument();
    const legal = screen.getByRole('navigation', { name: 'Legal' });
    expect(within(legal).getByRole('button', COOKIE_PREFERENCES)).toBeInTheDocument();
  });
});

describe('the site header', () => {
  it('offers the menus and a Pricing link in one named navigation', () => {
    render(<SiteHeader />);
    const nav = screen.getByRole('navigation', { name: 'Primary' });
    expect(
      within(nav)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(NAV_GROUPS.map((group) => group.label));
    expect(within(nav).getByRole('link', { name: 'Pricing' })).toHaveAttribute('href', '/pricing');
  });

  it('links no social account in the header or the footer, since none is confirmed as ours', () => {
    render(
      <>
        <SiteHeader />
        <SiteFooter />
      </>,
    );
    for (const link of screen.getAllByRole('link')) {
      expect(link.getAttribute('href')).not.toMatch(SOCIAL_HOSTS);
    }
  });
});

describe.each(NAV_GROUPS.map((group) => [group.label, group] as const))(
  'the %s menu from the keyboard',
  (label, group) => {
    it('opens on Enter with every link named, and closes on Escape with focus back on the trigger', async () => {
      const user = userEvent.setup();
      render(<SiteNav />);
      const trigger = screen.getByRole('button', { name: label });
      expect(trigger).toHaveAttribute('aria-expanded', 'false');

      trigger.focus();
      await user.keyboard('{Enter}');
      expect(trigger).toHaveAttribute('aria-expanded', 'true');

      const panel = document.getElementById(trigger.getAttribute('aria-controls') ?? '');
      expect(panel).toBeVisible();
      const links = within(panel as HTMLElement).getAllByRole('link');
      expect(links.map((link) => link.getAttribute('href'))).toEqual([
        ...group.items.map((item) => item.href),
        ...(group.footer ? [group.footer.href] : []),
      ]);
      for (const link of links) expect(link).toHaveAccessibleName();

      await user.keyboard('{Escape}');
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(trigger).toHaveFocus();
    });
  },
);

describe('an open menu', () => {
  it('closes when the page scrolls', () => {
    render(<SiteNav />);
    const trigger = screen.getByRole('button', { name: NAV_GROUPS[0]?.label });
    fireEvent.mouseEnter(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');

    fireEvent.scroll(window);

    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });
});

describe('the phone menu', () => {
  async function openMenuAt(pathname: string) {
    viewed.pathname = pathname;
    render(<SiteMenu signedIn={false} />);
    await userEvent.click(screen.getByRole('button', { name: 'Menu' }));
    return within(screen.getByRole('dialog')).getByRole('navigation', { name: 'Site' });
  }

  it('links every destination the header menus list', async () => {
    const nav = await openMenuAt('/');
    for (const group of NAV_GROUPS) {
      await userEvent.click(within(nav).getByRole('button', { name: group.label }));
      const links = hrefs(nav);
      for (const item of group.items) expect(links, item.href).toContain(item.href);
      if (group.footer) expect(links).toContain(group.footer.href);
    }
  });

  it.each(['/features', '/download'])(
    'marks only the page being viewed as current on %s',
    async (pathname) => {
      const nav = await openMenuAt(pathname);
      expect(
        within(nav)
          .getAllByRole('link')
          .filter((link) => link.getAttribute('aria-current') === 'page')
          .map((link) => link.getAttribute('href')),
      ).toEqual([pathname]);
    },
  );
});
