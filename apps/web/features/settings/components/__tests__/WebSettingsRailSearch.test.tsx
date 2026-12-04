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

function searchResultRows(query: string): { name: string; parent: string }[] {
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search settings' }), {
    target: { value: query },
  });
  const nav = screen.getByRole('navigation', { name: 'Settings navigation' });
  return within(nav)
    .queryAllByRole('button')
    .filter((button) => button.getAttribute('aria-controls') === 'settings-pane')
    .map((button) => ({
      name: button.textContent?.replace(/Beta$/, '') ?? '',
      parent: button.querySelector('[data-testid="settings-nav-matched-field"]')?.textContent ?? '',
    }));
}

describe('settings search gives a folded section its own result, showing its parent', () => {
  it.each([
    ['Security', 'Account'],
    ['Workspace', 'Account'],
    ['Referrals', 'Account'],
    ['Reflect', 'Wellbeing'],
    ['Time and focus', 'Wellbeing'],
    ['Slack app', 'Connectors'],
    ['Voice', 'General'],
    ['Keyboard', 'General'],
  ])('lists %s as a result of %s', (partLabel, parent) => {
    render(<Harness />);

    const rows = searchResultRows(partLabel);

    expect(rows).toContainEqual({ name: `${partLabel}${parent}`, parent });
  });

  it('opens the part, by its own key, when its result is chosen', () => {
    const onSectionChange = vi.fn();
    render(
      <SettingsModal
        open
        onClose={vi.fn()}
        activeSection="general"
        onSectionChange={onSectionChange}
        navGroups={WEB_SETTINGS_NAV_GROUPS}
        sectionContent={{ general: <p>General content</p> }}
      />,
    );
    searchResultRows('Time and focus');

    fireEvent.click(screen.getByRole('button', { name: 'Time and focus' }));

    expect(onSectionChange).toHaveBeenCalledWith('time-focus');
  });

  it('keeps a parent row matching its own label, without the parts it holds', () => {
    render(<Harness />);

    expect(searchResultRows('Account').map((row) => row.name)).toEqual(['Account']);
    expect(searchResultRows('Wellbeing').map((row) => row.name)).toEqual(['Wellbeing']);
  });

  it('finds Help by its own row', () => {
    render(<Harness />);

    expect(searchResultRows('Help').map((row) => row.name)).toEqual(['Help']);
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
