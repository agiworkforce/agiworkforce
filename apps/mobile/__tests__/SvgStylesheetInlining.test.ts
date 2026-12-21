import { parse, type XmlAST } from 'react-native-svg';
import { inlineStyles } from 'react-native-svg/css';

const SOURCE = [
  '<svg viewBox="0 0 10 10">',
  '<style>',
  '.mark { fill: red; }',
  'rect[role="img"] { stroke: green; }',
  '#dot { opacity: 0.5; }',
  'g > rect { stroke-width: 3; }',
  '</style>',
  '<rect class="mark" width="4" height="4"/>',
  '<rect role="img" width="1" height="1"/>',
  '<rect id="dot" width="1" height="1"/>',
  '<g><rect width="1" height="1"/></g>',
  '<rect width="2" height="2"/>',
  '<rect role="presentation" width="1" height="1"/>',
  '<g><a><rect width="1" height="1"/></a></g>',
  '</svg>',
].join('');

function inlinedRectStyles(): unknown[] {
  const styles: unknown[] = [];
  const collect = (node: XmlAST) => {
    if (node.tag === 'rect') styles.push(node.style);
    for (const child of node.children) {
      if (typeof child !== 'string') collect(child);
    }
  };
  parse(SOURCE, (document) => {
    const styled = inlineStyles(document);
    collect(styled);
    return styled;
  });
  return styles;
}

describe('an SVG stylesheet under the mobile test runtime', () => {
  it('reaches elements by class, attribute value, id and direct parent, and no others', () => {
    expect(inlinedRectStyles()).toEqual([
      { fill: 'red' },
      { stroke: 'green' },
      { opacity: '0.5' },
      { strokeWidth: '3' },
      undefined,
      undefined,
      undefined,
    ]);
  });
});
