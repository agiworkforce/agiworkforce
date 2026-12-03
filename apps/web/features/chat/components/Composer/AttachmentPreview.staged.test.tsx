import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AttachmentPreview } from './AttachmentPreview';

function renderImage(name: string) {
  const file = new File(['x'], name, { type: 'image/png' });
  render(
    <AttachmentPreview previews={[{ file, url: 'blob:img', type: 'image' }]} onRemove={vi.fn()} />,
  );
  return screen.getByTestId('attachment-image-name');
}

describe('AttachmentPreview staged image', () => {
  it('shows the whole image and names the file under it', () => {
    const label = renderImage('tiles.png');

    expect(label.querySelector('[aria-hidden="true"]')?.textContent).toBe('tiles.png');
    expect(screen.getByRole('img', { name: 'tiles.png' }).className).toContain('object-contain');
  });

  it('keeps the extension and gives the full name on hover for a long name', () => {
    const name = 'restaurant-dinner-menu-final.png';
    const label = renderImage(name);

    expect(label.getAttribute('title')).toBe(name);
    expect(label.querySelector('[aria-hidden="true"]')?.textContent).toMatch(/….*\.png$/);
    expect(label.querySelector('.sr-only')?.textContent).toBe(name);
  });
});
