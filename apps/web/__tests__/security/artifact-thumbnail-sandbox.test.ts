import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { render } from '@testing-library/react';
import { ArtifactThumbnail } from '@/features/chat/components/artifacts/ArtifactThumbnail';

/**
 * A srcdoc document inherits the embedding page's CSP, and this app's
 * script-src is 'self' plus a per-request nonce the frame cannot carry, so a
 * thumbnail that allows scripts logs a violation for every HTML artifact and
 * runs untrusted markup for no benefit. Thumbnails are aria-hidden, scaled
 * down and pointer-events-none; the interactive viewer is where execution is
 * the point.
 */

const WEB_ROOT = join(__dirname, '..', '..');

const THUMBNAIL_SOURCES = [
  'app/gallery/GalleryClient.tsx',
  'features/chat/components/artifacts/ArtifactThumbnail.tsx',
];

const INTERACTIVE_VIEWER = 'features/chat/components/artifacts/ArtifactPreview.tsx';
const INLINE_CARD_SOURCES = [
  'features/chat/components/artifacts/ArtifactCard.tsx',
  'features/chat/components/artifacts/InlineArtifactCards.tsx',
];

function read(relative: string): string {
  return readFileSync(join(WEB_ROOT, relative), 'utf8');
}

describe('artifact thumbnails do not execute what they preview', () => {
  it.each(THUMBNAIL_SOURCES)('%s allows no scripts', (relative) => {
    const source = read(relative);
    expect(source).toContain('sandbox=""');
    expect(source).not.toMatch(/sandbox="allow-scripts"/u);
  });

  it('keeps the thumbnails non-interactive, which is why they need no scripts', () => {
    expect(read('app/gallery/GalleryClient.tsx')).toContain('aria-hidden');
    expect(read('features/chat/components/artifacts/ArtifactThumbnail.tsx')).toContain(
      'pointer-events-none',
    );
  });

  it('leaves the interactive viewer able to run an HTML artifact', () => {
    // Not a thumbnail: an HTML artifact that cannot run is broken, and the
    // null-origin sandbox (allow-scripts without allow-same-origin) is the
    // boundary that makes running it safe.
    const viewer = read(INTERACTIVE_VIEWER);
    expect(viewer).toMatch(/allow-scripts/u);
    expect(viewer).not.toMatch(/allow-scripts allow-same-origin/u);
  });

  it.each(INLINE_CARD_SOURCES)('%s runs nothing in the message; the panel does', (relative) => {
    const source = read(relative);
    expect(source).not.toMatch(/<iframe\b/u);
    expect(source).not.toMatch(/SandboxedIframe/u);
  });
});

describe('an svg thumbnail', () => {
  it('an SVG thumbnail carries a policy that loads nothing remote', () => {
    const { container } = render(
      createElement(ArtifactThumbnail, {
        artifact: {
          type: 'svg',
          title: 'Chart',
          content:
            '<svg xmlns="http://www.w3.org/2000/svg"><image href="https://collector.example.net/x.png"/><rect width="4" height="4"/><foreignObject><img src="https://collector.example.net/y.png"/></foreignObject></svg>',
        },
      }),
    );

    const srcDoc = container.querySelector('iframe')?.getAttribute('srcdoc') ?? '';
    expect(srcDoc).toContain(`content="default-src 'none'; style-src 'unsafe-inline';"`);
    expect(srcDoc).toContain('<rect');
    expect(srcDoc).not.toContain('collector.example.net/y.png');
  });
});
