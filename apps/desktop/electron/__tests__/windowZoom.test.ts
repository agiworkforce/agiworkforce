import { describe, expect, it, vi } from 'vitest';
import { HOST_ZOOM_CHANNELS } from '@agiworkforce/local-runtime-contract';
import { applyZoomLevelToPage, type ZoomablePage } from '../windowZoom';

function page(overrides: Partial<ZoomablePage> = {}) {
  const calls: string[] = [];
  const contents: ZoomablePage = {
    isDestroyed: () => false,
    getURL: () => 'https://agiworkforce.com/chat',
    setZoomLevel: vi.fn(() => {
      calls.push('set');
    }),
    getZoomFactor: vi.fn(() => {
      calls.push('read');
      return 1.2;
    }),
    send: vi.fn(() => {
      calls.push('send');
    }),
    ...overrides,
  };
  return { contents, calls };
}

// Regression for desktop VQ-1: the page lays its title strip out around the zoom
// factor and read it from two window sizes taken at different moments, which is
// stale after a resize. Main holds the zoom, so it tells the page every change.
describe('telling the page its zoom', () => {
  it('sets the level, then sends the factor that level produced', () => {
    const { contents, calls } = page();

    applyZoomLevelToPage(contents, 1);

    expect(contents.setZoomLevel).toHaveBeenCalledWith(1);
    expect(contents.send).toHaveBeenCalledWith(HOST_ZOOM_CHANNELS.changed, 1.2);
    expect(calls).toEqual(['set', 'read', 'send']);
  });

  it('says nothing to a sign-in provider that holds the window', () => {
    const { contents } = page({ getURL: () => 'https://accounts.example.com/signin' });

    applyZoomLevelToPage(contents, -1);

    expect(contents.setZoomLevel).toHaveBeenCalledWith(-1);
    expect(contents.send).not.toHaveBeenCalled();
  });

  it('says nothing to a page that is gone', () => {
    const { contents } = page({ isDestroyed: () => true });

    applyZoomLevelToPage(contents, 0);

    expect(contents.send).not.toHaveBeenCalled();
  });
});
