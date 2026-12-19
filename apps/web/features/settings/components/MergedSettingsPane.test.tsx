import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import { MergedSettingsPane, settingsBlockId } from './MergedSettingsPane';

afterEach(cleanup);

const BLOCKS = [
  { key: 'general', label: 'General', content: <p>General content</p> },
  { key: 'voice', label: 'Voice', content: <p>Voice content</p> },
  { key: 'keyboard', label: 'Keyboard', content: <p>Keyboard content</p> },
];

describe('a pane that holds merged sections', () => {
  it('shows its own section first and each merged one as a labelled block', () => {
    render(<MergedSettingsPane blocks={BLOCKS} focusKey="general" />);
    expect(screen.getByText('General content')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Voice' }).textContent).toBe('Voice content');
    expect(screen.getByRole('region', { name: 'Keyboard' }).textContent).toBe('Keyboard content');
    expect(screen.queryByRole('region', { name: 'General' })).toBeNull();
  });

  it('scrolls the block an old address names into view, and leaves the pane top alone', () => {
    const original = HTMLElement.prototype.scrollIntoView;
    const scrollIntoView = vi.fn();
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
    onTestFinished(() => {
      HTMLElement.prototype.scrollIntoView = original;
    });
    const view = render(<MergedSettingsPane blocks={BLOCKS} focusKey="general" />);
    expect(scrollIntoView).not.toHaveBeenCalled();

    view.rerender(<MergedSettingsPane blocks={BLOCKS} focusKey="keyboard" />);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
    expect(scrollIntoView.mock.contexts[0]).toBe(
      document.getElementById(settingsBlockId('keyboard')),
    );
  });
});
