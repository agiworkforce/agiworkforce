import { render } from '@testing-library/react-native';

jest.mock('../MathBlock', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Text: MockText } = require('react-native') as typeof import('react-native');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { createElement, useContext } = require('react') as typeof import('react');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const metrics = require('../inlineTextMetrics') as typeof import('../inlineTextMetrics');
  return {
    MathBlock: ({ latex }: { latex: string }) => {
      const text = useContext(metrics.InlineTextMetricsContext);
      return createElement(MockText, null, `${latex} in ${text.fontSize}/${text.lineHeight}`);
    },
  };
});
jest.mock('../CodeBlockCopyButton', () => ({ CodeBlockCopyButton: () => null }));

import { chatTypography, typeScale } from '@/src/ui/theme/tokens';
import { renderMarkdownContent } from '../MessageContentRenderer';

function textOf(content: string, latex: string): string {
  const { getByText } = render(<>{renderMarkdownContent(content)}</>);
  return getByText(new RegExp(`^${latex.replace(/[\\^$]/g, '\\$&')} in `)).props.children;
}

const body = `${chatTypography.body.fontSize}/${chatTypography.body.lineHeight}`;

describe('the text an inline formula is placed against', () => {
  it('is chat body text in a paragraph', () => {
    expect(textOf('Energy is $E = mc^2$ here.', 'E = mc^2')).toBe(`E = mc^2 in ${body}`);
  });

  it('is the cell text in a table header and a table row', () => {
    const table = '| $a$ | b |\n| --- | --- |\n| $x$ | y |';
    const cell = `${typeScale.footnote}/19`;

    expect(textOf(table, 'a')).toBe(`a in ${cell}`);
    expect(textOf(table, 'x')).toBe(`x in ${cell}`);
  });

  it('is the footnote text in a footnote', () => {
    const content = 'A claim.[^1]\n\n[^1]: Shown by $y^2$.';

    expect(textOf(content, 'y^2')).toBe(`y^2 in ${typeScale.footnote}/20`);
  });

  it('is the heading text in a heading', () => {
    const { fontSize, lineHeight } = chatTypography.heading2;

    expect(textOf('## The value of $k$', 'k')).toBe(`k in ${fontSize}/${lineHeight}`);
  });
});
