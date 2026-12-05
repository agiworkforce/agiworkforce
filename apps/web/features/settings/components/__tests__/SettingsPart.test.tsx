import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { SettingsPart, SettingsSectionTitle } from '../SettingsPart';

describe('a section title inside a pane', () => {
  it('is the page h1 where the section is the page', () => {
    render(<SettingsSectionTitle>Security</SettingsSectionTitle>);

    expect(screen.getByRole('heading', { level: 1, name: 'Security' })).toBeTruthy();
  });

  it('is an h2 where the section is a part of another page', () => {
    render(
      <div>
        <h1>Account</h1>
        <SettingsPart part="security">
          <SettingsSectionTitle className="text-h1">Security</SettingsSectionTitle>
        </SettingsPart>
        <SettingsPart part="team">
          <SettingsSectionTitle>Workspace</SettingsSectionTitle>
        </SettingsPart>
      </div>,
    );

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 2, name: 'Security' }).className).toBe('text-h1');
    expect(screen.getByRole('heading', { level: 2, name: 'Workspace' })).toBeTruthy();
  });

  it('keeps the h1 on the leading part of a page that has no title of its own', () => {
    render(
      <div>
        <SettingsPart part="time-focus" divided={false} leading>
          <SettingsSectionTitle>Time and focus</SettingsSectionTitle>
        </SettingsPart>
        <SettingsPart part="reflect">
          <SettingsSectionTitle>Reflect</SettingsSectionTitle>
        </SettingsPart>
      </div>,
    );

    expect(
      screen.getAllByRole('heading', { level: 1 }).map((heading) => heading.textContent),
    ).toEqual(['Time and focus']);
    expect(screen.getByRole('heading', { level: 2, name: 'Reflect' })).toBeTruthy();
  });
});
