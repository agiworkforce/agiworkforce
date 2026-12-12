import geistUrl from '@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url';
import newsreaderUrl from '@fontsource-variable/newsreader/files/newsreader-latin-opsz-normal.woff2?url';
import monoUrl from '@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2?url';

/**
 * The brand families the design tokens name (Geist, Newsreader, JetBrains Mono), bundled with the
 * extension: the tokens only name them, and an extension page has no web font host to fall back on,
 * so without these faces the page renders in the system font.
 */
export function welcomeFontFaces(): string {
  return `
    @font-face {
      font-family: 'Geist';
      font-style: normal;
      font-display: swap;
      font-weight: 100 900;
      src: url('${geistUrl}') format('woff2-variations');
    }
    @font-face {
      font-family: 'Newsreader';
      font-style: normal;
      font-display: swap;
      font-weight: 200 800;
      src: url('${newsreaderUrl}') format('woff2-variations');
    }
    @font-face {
      font-family: 'JetBrains Mono';
      font-style: normal;
      font-display: swap;
      font-weight: 100 800;
      src: url('${monoUrl}') format('woff2-variations');
    }
  `;
}
