import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import i18n from '@/app/i18n/index';
import { SkipLinks } from './SkipLinks';

describe('SkipLinks', () => {
  it('points the default skip link at the root layout main-content target', () => {
    render(<SkipLinks />);

    const mainLink = screen.getByRole('link', { name: 'Skip to main content' });
    expect(mainLink).toHaveAttribute('href', '#main-content');
    expect(screen.queryByRole('link', { name: 'Skip to navigation' })).not.toBeInTheDocument();
  });

  it('speaks the language of the reader', async () => {
    await i18n.changeLanguage('es');
    try {
      render(<SkipLinks />);

      expect(screen.getByRole('navigation', { name: 'Enlaces de salto' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Saltar al contenido principal' })).toHaveAttribute(
        'href',
        '#main-content',
      );
    } finally {
      await i18n.changeLanguage('en');
    }
  });

  it('offsets the focus ring against the page background, not a hardcoded black', () => {
    render(<SkipLinks />);

    const mainLink = screen.getByRole('link', { name: 'Skip to main content' });
    expect(mainLink.className).toContain('focus:ring-offset-background');
    expect(mainLink.className).not.toContain('ring-offset-black');
  });
});
