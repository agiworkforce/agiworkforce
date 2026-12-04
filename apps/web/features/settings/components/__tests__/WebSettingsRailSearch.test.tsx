import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SettingsModal } from '@agiworkforce/ui';

import { WEB_SETTINGS_PARTS } from '../../lib/web-settings-sections';
import { WEB_SETTINGS_NAV_GROUPS } from '../web-settings-navigation';

function Harness() {
  const [section, setSection] = useState('general');
  return (
    <SettingsModal
      open
      onClose={vi.fn()}
      activeSection={section}
      onSectionChange={setSection}
      navGroups={WEB_SETTINGS_NAV_GROUPS}
      sectionContent={{ general: <p>General content</p> }}
    />
  );
}

function searchResults(query: string): string[] {
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search settings' }), {
    target: { value: query },
  });
  const nav = screen.getByRole('navigation', { name: 'Settings navigation' });
  return within(nav)
    .queryAllByRole('button')
    .filter((button) => button.getAttribute('aria-controls') === 'settings-pane')
    .map((button) => button.textContent ?? '');
}

describe('settings search finds a folded section by the label it used to have', () => {
  it.each([
    ['Security', 'Account'],
    ['Workspace', 'Account'],
    ['Referrals', 'Account'],
    ['Reflect', 'Wellbeing'],
    ['Time and focus', 'Wellbeing'],
    ['Slack app', 'Connectors'],
    ['Voice', 'General'],
    ['Keyboard', 'General'],
  ])('finds %s on %s', (oldLabel, parent) => {
    render(<Harness />);

    const results = searchResults(oldLabel);

    expect(results.some((label) => label.startsWith(parent))).toBe(true);
    expect(results).not.toContain(oldLabel);
  });

  it('finds Help by its own row', () => {
    render(<Harness />);

    expect(searchResults('Help')).toEqual(['Help']);
  });

  it('covers every folded section', () => {
    expect(Object.keys(WEB_SETTINGS_PARTS).sort()).toEqual(
      [
        'keyboard',
        'referrals',
        'reflect',
        'security',
        'slack',
        'team',
        'time-focus',
        'voice',
      ].sort(),
    );
  });
});
