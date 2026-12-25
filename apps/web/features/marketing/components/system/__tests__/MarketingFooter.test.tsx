import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { COOKIE_CONSENT_OPEN_EVENT } from '@shared/lib/cookie-consent';

import { MarketingFooter } from '../MarketingFooter';
import { FOOTER_COLUMNS, FOOTER_LEGAL } from '../nav';

const COOKIE_PREFERENCES = { name: 'Cookie preferences' };

afterEach(() => {
  vi.restoreAllMocks();
});

describe('MarketingFooter', () => {
  it('keeps the AGI name in the copyright instead of a symbol', () => {
    const { container } = render(<MarketingFooter />);
    const copyright = container.querySelector('.agi-ds-footer-copyright');
    expect(copyright).toHaveTextContent(`© ${new Date().getUTCFullYear()} AGI. Proprietary.`);
    expect(copyright?.querySelector('img')).toBeNull();
  });
  it('makes no universal release or routing promise in its brand statement', () => {
    render(<MarketingFooter />);
    expect(
      screen.getByRole('contentinfo').querySelector('.agi-ds-footer-statement'),
    ).toHaveTextContent('One workspace for AI-assisted work.');
    expect(
      screen.getByRole('contentinfo').querySelector('.agi-ds-footer-statement')?.textContent,
    ).not.toMatch(/six surfaces|your keys|anything leaves your device/u);
  });

  it('exposes the columns and the legal row as named navigation landmarks', () => {
    render(<MarketingFooter />);

    expect(screen.getByRole('navigation', { name: 'Footer' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Legal' })).toBeInTheDocument();
    expect(screen.getAllByRole('navigation')).toHaveLength(2);
  });

  it('titles each column with a heading that labels its list, and lists links only', () => {
    render(<MarketingFooter />);
    const columns = screen.getByRole('navigation', { name: 'Footer' });

    const headings = within(columns).getAllByRole('heading', { level: 2 });
    expect(headings.map((heading) => heading.textContent)).toEqual(
      FOOTER_COLUMNS.map((column) => column.title),
    );

    for (const column of FOOTER_COLUMNS) {
      const list = within(columns).getByRole('list', { name: column.title });
      const items = within(list).getAllByRole('listitem');
      expect(items).toHaveLength(column.links.length);
      expect(within(list).getAllByRole('link')).toHaveLength(column.links.length);
    }

    expect(columns.querySelectorAll('li.agi-ds-footer-title')).toHaveLength(0);
    expect(columns.querySelectorAll('li')).toHaveLength(
      within(columns).getAllByRole('link').length,
    );
  });

  it('keeps every legal link inside the Legal landmark', () => {
    render(<MarketingFooter />);
    const legal = screen.getByRole('navigation', { name: 'Legal' });

    expect(
      within(legal)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual(FOOTER_LEGAL.map((link) => link.href));
  });

  it('opens the legal row with Privacy choices, linked to the privacy requests page', () => {
    render(<MarketingFooter />);
    const first = within(screen.getByRole('navigation', { name: 'Legal' })).getAllByRole('link')[0];

    expect(first).toHaveTextContent('Privacy choices');
    expect(first).toHaveAttribute('href', '/privacy/requests');
  });

  it('lists surfaces by name only, with availability left to the release status page', () => {
    render(<MarketingFooter />);
    const footer = screen.getByRole('navigation', { name: 'Footer' });
    const surfaces = within(footer).getByRole('list', { name: 'Apps' });
    const column = FOOTER_COLUMNS.find((entry) => entry.title === 'Apps')!;
    expect(
      within(surfaces)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(column.links.map((link) => link.label));
    expect(surfaces.querySelector('.agi-ds-footer-link-status')).toBeNull();
    expect(column.links.at(-1)).toEqual({ href: '/download', label: 'Download' });
  });

  it('opens the cookie manager from a real button placed after the Cookies link', () => {
    const dispatch = vi.spyOn(window, 'dispatchEvent');
    render(<MarketingFooter />);
    const legal = screen.getByRole('navigation', { name: 'Legal' });

    const button = within(legal).getByRole('button', COOKIE_PREFERENCES);
    expect(button).toHaveAttribute('type', 'button');
    expect(button.previousElementSibling).toBe(
      within(legal).getByRole('link', { name: 'Cookies' }),
    );

    fireEvent.click(button);

    const opened = dispatch.mock.calls.map(([event]) => event.type);
    expect(opened).toContain(COOKIE_CONSENT_OPEN_EVENT);
  });

  it('shows no social account links, since none is confirmed as ours', () => {
    render(<MarketingFooter />);
    const hosts = /twitter\.com|x\.com|github\.com|linkedin\.com|youtube\.com|instagram\.com/;
    for (const link of within(screen.getByRole('contentinfo')).getAllByRole('link')) {
      expect(link.getAttribute('href')).not.toMatch(hosts);
    }
  });

  it('keeps the Legal landmark and the cookie control in the condensed footer', () => {
    render(<MarketingFooter condensed />);

    expect(screen.queryByRole('navigation', { name: 'Footer' })).not.toBeInTheDocument();
    const legal = screen.getByRole('navigation', { name: 'Legal' });
    expect(within(legal).getByRole('button', COOKIE_PREFERENCES)).toBeInTheDocument();
    expect(within(legal).getByRole('link', { name: 'Cookies' })).toBeInTheDocument();
  });
});
