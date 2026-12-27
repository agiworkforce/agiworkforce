import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { FaviconImage } from '../FaviconImage';
import { SourceFaviconStack } from '../SourceFaviconStack';

afterEach(cleanup);

const props = { className: 'h-4 w-4', fallbackClassName: 'h-4 w-4 text-muted-foreground' };

describe('FaviconImage', () => {
  it('draws the icon on a light plate so a near-black mark stays visible in the dark theme', () => {
    const { container } = render(<FaviconImage src="https://icons.example/nyt.png" {...props} />);
    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    expect(img?.className).toContain('bg-[var(--plate-fill)]');
    expect(container.querySelector('[data-favicon-fallback]')).toBeNull();
  });

  it('swaps a failed image for a neutral globe, never a letter or an empty disc', () => {
    const { container } = render(<FaviconImage src="https://icons.example/gone.png" {...props} />);
    fireEvent.error(container.querySelector('img')!);
    expect(container.querySelector('img')).toBeNull();
    const globe = container.querySelector('svg[data-favicon-fallback]');
    expect(globe).not.toBeNull();
    expect(container.textContent).toBe('');
  });

  it('shows the globe for an image that had already failed before the handler attached', () => {
    const complete = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'complete');
    Object.defineProperty(HTMLImageElement.prototype, 'complete', {
      configurable: true,
      get: () => true,
    });
    try {
      const { container } = render(
        <FaviconImage src="https://icons.example/early.png" {...props} />,
      );
      expect(container.querySelector('img')).toBeNull();
      expect(container.querySelector('svg[data-favicon-fallback]')).not.toBeNull();
    } finally {
      if (complete) Object.defineProperty(HTMLImageElement.prototype, 'complete', complete);
    }
  });

  it('shows the globe when there is no icon address', () => {
    const { container } = render(<FaviconImage src={undefined} {...props} />);
    expect(container.querySelector('svg[data-favicon-fallback]')).not.toBeNull();
  });

  it('gives the stacked icons of the Sources pill the same plate and fallback', () => {
    const { container } = render(
      <SourceFaviconStack
        sources={[{ url: 'https://www.nytimes.com/a' }, { url: 'https://www.formula1.com/b' }]}
      />,
    );
    const images = Array.from(container.querySelectorAll('img'));
    expect(images).toHaveLength(2);
    for (const image of images) expect(image.className).toContain('bg-[var(--plate-fill)]');
    expect(container.firstElementChild?.className).toContain(
      '[&>[data-favicon-fallback]~[data-favicon-fallback]]:hidden',
    );
    fireEvent.error(images[0]!);
    expect(container.querySelectorAll('svg[data-favicon-fallback]')).toHaveLength(1);
    expect(container.querySelectorAll('img')).toHaveLength(1);
  });
});
