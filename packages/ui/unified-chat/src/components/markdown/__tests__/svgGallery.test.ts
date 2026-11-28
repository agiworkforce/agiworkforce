import { describe, expect, it } from 'vitest';

import { extractSvgSlides, fitSvgToFrame } from '../svgGallery';

const SQUARE = (fill: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="${fill}"/></svg>`;

describe('svg concept slides', () => {
  it('turns three svg fences into slides and removes the raw source', () => {
    const markdown = [
      'Here are the concepts.',
      '',
      '```svg',
      SQUARE('#2f6fed'),
      '```',
      '',
      '```svg',
      SQUARE('#1f4fd8'),
      '```',
      '',
      '```svg',
      SQUARE('#5b8def'),
      '```',
    ].join('\n');
    const extracted = extractSvgSlides(markdown);

    expect(extracted.slides).toHaveLength(3);
    expect(extracted.markdown).not.toContain('<svg');
    expect(extracted.markdown).toContain('Here are the concepts.');
  });

  it('splits several svg roots in one fence', () => {
    const markdown = [
      '```svg',
      SQUARE('#111111'),
      SQUARE('#222222'),
      SQUARE('#333333'),
      '```',
    ].join('\n');
    expect(extractSvgSlides(markdown).slides).toHaveLength(3);
  });

  it('lifts an unfenced svg reply into a slide', () => {
    const extracted = extractSvgSlides(`${SQUARE('#111111')}\n`);
    expect(extracted.slides).toHaveLength(1);
    expect(extracted.markdown.trim()).toBe('');
  });

  it('leaves svg inside a non-svg fence alone', () => {
    const markdown = ['```html', SQUARE('#111111'), '```'].join('\n');
    const extracted = extractSvgSlides(markdown);
    expect(extracted.slides).toHaveLength(0);
    expect(extracted.markdown).toBe(markdown);
  });

  it('scales a width and height svg to its frame through a viewBox', () => {
    const fitted = fitSvgToFrame(
      '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="330"/></svg>',
    );
    expect(fitted.aspect).toBe(1);
    expect(fitted.svg).toContain('viewBox="0 0 400 400"');
    expect(fitted.svg.slice(0, fitted.svg.indexOf('>'))).not.toContain('width=');
  });
});
