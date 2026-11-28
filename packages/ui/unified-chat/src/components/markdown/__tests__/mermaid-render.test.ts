import { describe, expect, it } from 'vitest';

import { MERMAID_CONFIG, bakeDiagramPresentation } from '../mermaid-render';

const SVG_NS = 'xmlns="http://www.w3.org/2000/svg"';

function bake(inner: string, attributes = 'viewBox="0 0 200 100" width="100%"'): Document {
  const baked = bakeDiagramPresentation(`<svg ${SVG_NS} ${attributes}>${inner}</svg>`);
  return new DOMParser().parseFromString(baked, 'image/svg+xml');
}

describe('mermaid configuration', () => {
  it('draws plain svg text with right-angle connectors', () => {
    expect(MERMAID_CONFIG.securityLevel).toBe('strict');
    expect(MERMAID_CONFIG.theme).toBe('base');
    expect(MERMAID_CONFIG.htmlLabels).toBe(false);
    expect(MERMAID_CONFIG.flowchart?.htmlLabels).toBe(false);
    expect(MERMAID_CONFIG.flowchart?.curve).toBe('stepAfter');
  });
});

describe('flowchart roles', () => {
  const stadium = (id: string) =>
    `<g class="node default" id="m-flowchart-${id}-0"><g class="label-container"><path d="M0 0"/></g></g>`;
  const rectangle = (id: string) =>
    `<g class="node default" id="m-flowchart-${id}-1"><rect class="label-container"/></g>`;
  const decision = (id: string) =>
    `<g class="node default" id="m-flowchart-${id}-2"><polygon class="label-container" points="50,0 100,50 50,100 0,50"/></g>`;
  const edges = (...ids: string[]) =>
    `<g class="edgePaths">${ids.map((id) => `<path id="m-L_${id}_0"/>`).join('')}</g>`;

  it('marks a pill with only outgoing edges as the start and one with only incoming as the end', () => {
    const doc = bake(stadium('A') + rectangle('B') + stadium('C') + edges('A_B', 'B_C'));
    expect(doc.querySelector('[id="m-flowchart-A-0"]')?.classList.contains('node-start')).toBe(
      true,
    );
    expect(doc.querySelector('[id="m-flowchart-C-0"]')?.classList.contains('node-end')).toBe(true);
    expect(doc.querySelector('[id="m-flowchart-B-1"]')?.getAttribute('class')).toBe('node default');
  });

  it('marks a diamond as a decision and leaves a skewed four-point polygon alone', () => {
    const skewed = `<g class="node default" id="m-flowchart-S-3"><polygon class="label-container" points="0,0 80,10 70,60 5,50"/></g>`;
    const doc = bake(decision('D') + skewed);
    expect(doc.querySelector('[id="m-flowchart-D-2"]')?.classList.contains('node-decision')).toBe(
      true,
    );
    expect(doc.querySelector('[id="m-flowchart-S-3"]')?.classList.contains('node-decision')).toBe(
      false,
    );
  });

  it('marks neither role for a pill that is both entered and left', () => {
    const doc = bake(stadium('A') + stadium('B') + stadium('C') + edges('A_B', 'B_C'));
    const middle = doc.querySelector('[id="m-flowchart-B-0"]');
    expect(middle?.classList.contains('node-start')).toBe(false);
    expect(middle?.classList.contains('node-end')).toBe(false);
  });
});

describe('edge labels', () => {
  it('pads the pill behind a label evenly around its text', () => {
    const doc = bake(
      '<g class="edgeLabel"><rect class="background" x="-10" y="-5" width="20" height="10"/></g>',
    );
    const rect = doc.querySelector('.edgeLabel rect.background');
    expect(rect?.getAttribute('x')).toBe('-18');
    expect(rect?.getAttribute('y')).toBe('-7');
    expect(rect?.getAttribute('width')).toBe('36');
    expect(rect?.getAttribute('height')).toBe('14');
  });

  it('leaves a label background without a size untouched', () => {
    const doc = bake('<g class="edgeLabel"><rect class="background" x="0" y="0"/></g>');
    expect(doc.querySelector('.edgeLabel rect')?.hasAttribute('width')).toBe(false);
  });
});

describe('mind map labels', () => {
  it('centres a label on its node and anchors the text in the middle', () => {
    const doc = bake(
      '<g class="mindmap-node"><g class="label" transform="translate(-30, 5)"><text><tspan>Team</tspan></text></g></g>',
    );
    const label = doc.querySelector('.mindmap-node > .label');
    expect(label?.getAttribute('transform')).toBe('translate(0, 5)');
    expect(label?.querySelector('tspan')?.getAttribute('text-anchor')).toBe('middle');
  });
});

describe('mind map nodes', () => {
  const node =
    '<g class="node mindmap-node section-0"><path class="node-bkg node-0" d="M-50 8.5     v-17     q0,-5 5,-5     h90     q5,0 5,5     v17     q0,5 -5,5     h-90     q-5,0 -5,-5     Z"/></g>';

  it('grows a box around its label and the canvas by the same amount so no edge is clipped', () => {
    const svg = bake(node).documentElement;
    expect(svg.querySelector('path.node-bkg')?.getAttribute('d')).toBe(
      'M-56 12.5v-25q0,-5 5,-5h102q5,0 5,5v25q0,5 -5,5h-102q-5,0 -5,-5Z',
    );
    expect(svg.getAttribute('viewBox')).toBe('-6 -4 212 108');
    expect(svg.getAttribute('width')).toBe('212');
    expect(svg.getAttribute('height')).toBe('108');
  });

  it('grows the root circle', () => {
    const doc = bake('<g class="node mindmap-node section-root"><circle r="58"/></g>');
    expect(doc.querySelector('circle')?.getAttribute('r')).toBe('64');
  });

  it('leaves a box it cannot read and a diagram without mind map nodes untouched', () => {
    const unreadable = bake(
      '<g class="node mindmap-node"><path class="node-bkg" d="M0 0L5 5Z"/></g>',
    );
    expect(unreadable.querySelector('path')?.getAttribute('d')).toBe('M0 0L5 5Z');
    expect(bake('<g class="node"><rect/></g>').documentElement.getAttribute('viewBox')).toBe(
      '0 0 200 100',
    );
  });
});

describe('natural size', () => {
  it('replaces a percentage width with the viewBox size so the page decides the fit', () => {
    const svg = bake('', 'viewBox="0 0 200.4 99.2" width="100%"').documentElement;
    expect(svg.getAttribute('width')).toBe('201');
    expect(svg.getAttribute('height')).toBe('100');
    expect(svg.getAttribute('font-size')).toBe('14px');
  });
});
