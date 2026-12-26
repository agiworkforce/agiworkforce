import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { primaryModifierLabel } from '@agiworkforce/ui';
import { KEYBOARD_SHORTCUT_DOCS } from '@features/chat/hooks/use-keyboard-shortcuts';
import { takeRequestedFeedbackKind } from '@/lib/feedback/open-report';
import { onAppCommand } from '@shared/lib/app-commands';
import { isWebSettingsSection } from '../../lib/web-settings-sections';
import { HelpSection } from '../HelpSection';

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ conversations: [], nextCursor: null }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      ),
    ),
  );
});

afterEach(() => vi.restoreAllMocks());

describe('HelpSection keyboard shortcuts hint', () => {
  it('quotes the binding the chat surface actually listens for', () => {
    const documented = KEYBOARD_SHORTCUT_DOCS.find(
      (shortcut) => shortcut.description === 'Show keyboard shortcuts',
    );
    if (!documented) throw new Error('Chat must document a show-shortcuts binding');

    render(<HelpSection />);

    const hint = screen.getByText(/anywhere in chat to see the full list/i);
    expect(hint.textContent).toContain(primaryModifierLabel());
    expect(hint.textContent).toContain(documented.key);
    expect(hint.textContent).not.toMatch(/Press\s+\?/);
  });
});

describe('HelpSection links', () => {
  // Every row draws an external-link icon. A row that navigated in place would
  // be making a promise the icon does not keep, and inside the desktop shell it
  // would replace the product with a documentation page.
  it('opens every row where its icon says it will', () => {
    render(<HelpSection />);

    const rows = screen.getAllByRole('link');
    expect(rows.length).toBeGreaterThan(4);
    for (const row of rows) {
      expect(row.getAttribute('target'), row.textContent ?? '').toBe('_blank');
      expect(row.getAttribute('rel'), row.textContent ?? '').toContain('noopener');
    }
  });
});

describe('HelpSection link targets', () => {
  const APP = path.resolve(__dirname, '../../../../app');

  it('carries no query string, which none of the pages it links to reads', () => {
    render(<HelpSection />);

    for (const row of screen.getAllByRole('link')) {
      expect(row.getAttribute('href'), row.textContent ?? '').not.toContain('?');
    }
  });

  it('opens the feedback form for a bug where the screen behind Settings has one', () => {
    const opened = vi.fn();
    const stop = onAppCommand('open-feedback', opened);
    const openWindow = vi.spyOn(window, 'open').mockReturnValue(null);
    render(<HelpSection />);

    fireEvent.click(screen.getByRole('button', { name: /Report a bug/ }));
    stop();

    expect(opened).toHaveBeenCalledTimes(1);
    expect(takeRequestedFeedbackKind()).toBe('bug');
    expect(openWindow).not.toHaveBeenCalled();
  });

  it('opens the section of the support page that takes bug reports where no screen has a form', () => {
    const openWindow = vi.spyOn(window, 'open').mockReturnValue(null);
    render(<HelpSection />);

    fireEvent.click(screen.getByRole('button', { name: /Report a bug/ }));

    const [href, target] = openWindow.mock.calls[0] ?? [];
    expect(target).toBe('_blank');
    const [pathname, fragment] = String(href).split('#');
    expect(pathname).toBe('/support');
    const page = readFileSync(path.join(APP, 'support', 'page.tsx'), 'utf8');
    expect(fragment).toBe('bugs');
    expect(page).toMatch(/<section id="bugs"[^>]*aria-labelledby="agi-support-bugs-title"/);
    expect(takeRequestedFeedbackKind()).toBeNull();
  });

  it('lists the account holder\u2019s support conversations, which the contact page sends them to', async () => {
    render(<HelpSection />);
    expect(screen.getByRole('heading', { name: 'Support conversations' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Message support' })).toBeVisible();
    // The accessibility page sends signed-in users here for this exact control.
    expect(screen.getByRole('button', { name: 'Report an accessibility barrier' })).toBeVisible();
    const accessibilityPage = readFileSync(path.join(APP, 'accessibility', 'page.tsx'), 'utf8');
    expect(accessibilityPage).toContain('Report an accessibility barrier');
    expect(await screen.findByText('No support conversations yet.')).toBeVisible();
    expect(isWebSettingsSection('help')).toBe(true);

    const contact = readFileSync(path.join(APP, 'contact', 'page.tsx'), 'utf8');
    expect(contact).toContain('href="/settings/help"');
    const support = readFileSync(path.join(APP, 'support', 'page.tsx'), 'utf8');
    expect(support).toContain('<MessageSupportButton />');
    for (const source of [contact, support]) expect(source).not.toMatch(/no ticket system/iu);
  });
});
