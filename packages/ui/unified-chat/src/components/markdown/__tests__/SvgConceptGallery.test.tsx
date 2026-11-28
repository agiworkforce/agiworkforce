import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { SvgConceptGallery } from '../SvgConceptGallery';

const SQUARE =
  '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="330" fill="yellow"/></svg>';

describe('SvgConceptGallery', () => {
  it('frames the whole drawing at its own aspect ratio', () => {
    render(<SvgConceptGallery slides={[SQUARE]} />);
    const frame = screen.getByTitle('Concept 1 of 1') as HTMLIFrameElement;
    expect(frame.style.aspectRatio).toBe('1 / 1');
    expect(frame.getAttribute('srcdoc')).toContain('viewBox="0 0 400 400"');
    expect(frame.getAttribute('srcdoc')).toContain('background:transparent');
  });

  it('shows the source when no slide can be drawn instead of nothing', () => {
    render(<SvgConceptGallery slides={['<svg><rect></svg>']} />);
    expect(screen.getByTestId('svg-concept-source').textContent).toContain('<rect>');
  });
});
