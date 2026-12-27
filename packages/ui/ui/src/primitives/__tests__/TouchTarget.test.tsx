import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { TOUCH_TARGET_CLASS } from '../../lib/touch-target';
import { SettingsModal } from '../../settings-modal';
import { Button } from '../Button';
import { SearchInput } from '../SearchInput';
import { Switch } from '../Switch';

const AREA = 'inset-[min(0px,calc((100%-44px)/2))]';
const AREA_RULE = 'inset: min(0px, calc((100% - 44px) / 2));';

describe('44 px under a finger', () => {
  it('is measured from the edge of the control, so a border takes nothing away', () => {
    expect(TOUCH_TARGET_CLASS).toContain(`pointer-coarse:after:${AREA}`);
  });

  it('belongs to every switch and every button, whatever their size', () => {
    render(
      <>
        <Switch aria-label="Quiet hours" />
        <Button size="xs">Small</Button>
        <Button size="icon" aria-label="More" />
      </>,
    );
    for (const control of [
      screen.getByRole('switch', { name: 'Quiet hours' }),
      screen.getByRole('button', { name: 'Small' }),
      screen.getByRole('button', { name: 'More' }),
    ]) {
      expect([...control.classList]).toEqual(expect.arrayContaining(TOUCH_TARGET_CLASS.split(' ')));
    }
  });

  it('leaves a button where its caller places it', () => {
    render(<Button className="absolute end-2">Close</Button>);
    const button = screen.getByRole('button', { name: 'Close' });
    expect(button.classList.contains('absolute')).toBe(true);
    expect(button.classList.contains('relative')).toBe(false);
  });

  it('lies behind a search field, which keeps the caret', () => {
    render(<SearchInput aria-label="Search chats" />);
    const field = screen.getByRole('searchbox', { name: 'Search chats' });
    expect(field.closest('label')?.className).toContain(`pointer-coarse:before:${AREA}`);
    expect(field.classList.contains('relative')).toBe(true);
  });

  it('covers what the pages of the settings window draw themselves', () => {
    render(
      <SettingsModal
        open
        onClose={vi.fn()}
        activeSection="general"
        onSectionChange={vi.fn()}
        sectionContent={{ general: <button type="button">Manage</button> }}
      />,
    );
    expect(screen.getByText('Manage').closest('[data-touch-area]')).not.toBeNull();
    const tokens = resolve(__dirname, '../../../../design-tokens/src/chat.css');
    const css = readFileSync(tokens, 'utf8').replace(/\s+/g, ' ');
    expect(css.slice(css.indexOf('[data-touch-area]'))).toContain(AREA_RULE);
  });
});
