import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ChromeSidePanelPreview } from '../ChromeSidePanelPreview';

describe('the Chrome extension preview', () => {
  it('shows the full Chrome window and native side panel in a single image', () => {
    render(<ChromeSidePanelPreview />);

    const preview = within(screen.getByRole('figure', { name: /1280 × 800 Chrome window/ }));
    const window = preview.getByRole('img', { name: /pinned AGI Extension/ });
    expect(window).toHaveAttribute('width', '2560');
    expect(window).toHaveAttribute('height', '1600');
    expect(preview.getAllByRole('img')).toHaveLength(1);
  });
});
