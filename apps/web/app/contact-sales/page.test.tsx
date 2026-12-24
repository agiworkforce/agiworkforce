import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

type ReactModule = typeof import('react');

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<ReactModule>()),
  ViewTransition: ({ children }: { children: unknown }) => children,
}));
vi.mock('@shared/components/layout/Header', () => ({ Header: () => null }));
vi.mock('@/features/site/components/SiteFooter', () => ({ SiteFooter: () => null }));

import { ENTERPRISE_SSO_COMING_SOON_LABEL } from '@agiworkforce/types';
import { CONTACT_EMAIL, contactMailto } from '@/lib/legal-constants';
import ContactSalesPage from './page';

function hero(): HTMLElement {
  const heading = document.getElementById('agi-contact-sales-title');
  const section = heading?.closest('section');
  if (!section) throw new Error('hero section not found');
  return section;
}

describe('ContactSalesPage hero', () => {
  it('links the address in both email actions to the canonical mailto', () => {
    render(<ContactSalesPage />);
    const links = screen.getAllByRole('link', { name: `Email ${CONTACT_EMAIL}` });

    expect(links).toHaveLength(2);
    links.forEach((link) => expect(link).toHaveAttribute('href', contactMailto()));
  });

  it('offers an email call to action in the hero', () => {
    render(<ContactSalesPage />);
    const cta = within(hero()).getByRole('link', { name: `Email ${CONTACT_EMAIL}` });
    expect(cta.getAttribute('href')).toMatch(new RegExp(`^mailto:${CONTACT_EMAIL}`));
    expect(
      within(hero()).getByRole('link', { name: 'See what Enterprise includes' }),
    ).toHaveAttribute('href', '/enterprise');
    expect(within(hero()).getByRole('heading', { level: 1 })).not.toHaveClass('sr-only');
    expect(hero()).toHaveTextContent(/what you’re trying to do, how big your team is/u);
  });

  it('keeps the closing Reach us button', () => {
    render(<ContactSalesPage />);
    expect(screen.getAllByRole('link', { name: `Email ${CONTACT_EMAIL}` })).toHaveLength(2);
  });

  it('writes the answers into a message and opens it only when the link is followed', () => {
    render(<ContactSalesPage />);
    const open = () =>
      decodeURIComponent(
        screen.getByRole('link', { name: 'Open in your email app' }).getAttribute('href') ?? '',
      );
    expect(open()).toContain('Team size:\n');

    fireEvent.change(screen.getByLabelText('Team size'), { target: { value: '40' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'CLI' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Web' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Audit export' }));

    expect(open()).toMatch(new RegExp(`^mailto:${CONTACT_EMAIL}\\?subject=Sales&body=`, 'u'));
    expect(open()).toContain('Team size: 40\nSurfaces: Web, CLI\n');
    expect(open()).toContain('Controls that matter first: Audit export\n');
    expect(screen.getByRole('region', { name: 'Your email so far' })).toHaveTextContent(
      'Surfaces: Web, CLI',
    );
  });

  it('calls single sign-on coming soon, as /enterprise does', () => {
    render(<ContactSalesPage />);
    expect(document.body).toHaveTextContent(
      `single sign-on is ${ENTERPRISE_SSO_COMING_SOON_LABEL}`,
    );
  });

  it('never opens a mail client on its own', () => {
    const source = readFileSync(join(process.cwd(), 'app/contact-sales/page.tsx'), 'utf8');
    expect(source).not.toMatch(/useEffect|location\./);
  });
});
