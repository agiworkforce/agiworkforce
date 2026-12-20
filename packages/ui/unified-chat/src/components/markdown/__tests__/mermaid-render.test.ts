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

describe('mind map overlap', () => {
  const box = (halfWidth: number, halfHeight: number, radius = 5) =>
    `M${-halfWidth} ${halfHeight - radius}v${-2 * (halfHeight - radius)}q0,${-radius} ${radius},${-radius}h${2 * (halfWidth - radius)}q${radius},0 ${radius},${radius}v${2 * (halfHeight - radius)}q0,${radius} ${-radius},${radius}h${-2 * (halfWidth - radius)}q${-radius},0 ${-radius},${-radius}Z`;
  const branch = (index: number, x: number, y: number, halfWidth = 40, halfHeight = 20) =>
    `<g class="node mindmap-node section-0" id="m-node_${index}" transform="translate(${x}, ${y})"><path class="node-bkg node-0" d="${box(halfWidth, halfHeight)}"/></g>`;
  const root = (x: number, y: number, radius = 30) =>
    `<g class="node mindmap-node section-root" id="m-node_0" transform="translate(${x}, ${y})"><circle r="${radius}"/></g>`;
  const edge = (from: number, to: number) =>
    `<path id="m-edge_${from}_${to}" d="M0,0C1,1,2,2,3,3"/>`;
  const edges = (...pairs: Array<[number, number]>) =>
    `<g class="edgePaths">${pairs.map(([from, to]) => edge(from, to)).join('')}</g>`;
  const attributes = 'viewBox="0 0 400 300" width="100%"';

  function placed(doc: Document, index: number) {
    const at = /translate\(([-\d.]+), ([-\d.]+)\)/.exec(
      doc.querySelector(`#m-node_${index}`)?.getAttribute('transform') ?? '',
    );
    return { x: Number(at?.[1]), y: Number(at?.[2]) };
  }

  it('moves a branch off the centre node and keeps the centre where it was', () => {
    const doc = bake(`${edges([0, 1])}${root(200, 150)}${branch(1, 215, 150)}`, attributes);
    expect(placed(doc, 0)).toEqual({ x: 200, y: 150 });
    const branchAt = placed(doc, 1);
    const gapX = Math.abs(branchAt.x - 200) - (36 + 46);
    const gapY = Math.abs(branchAt.y - 150) - (36 + 24);
    expect(Math.max(gapX, gapY)).toBeGreaterThanOrEqual(0);
  });

  it('draws the edge of a moved node to where it now is, and the canvas still holds it', () => {
    const doc = bake(`${edges([0, 1])}${root(200, 150)}${branch(1, 215, 150)}`, attributes);
    const moved = placed(doc, 1);
    expect(doc.querySelector('#m-edge_0_1')?.getAttribute('d')).toBe(
      `M200,150L${moved.x},${moved.y}`,
    );
    const [minX, , width] = (doc.documentElement.getAttribute('viewBox') ?? '')
      .split(' ')
      .map(Number) as [number, number, number];
    expect(minX + width).toBeGreaterThanOrEqual(moved.x + 46);
  });

  it('pushes two overlapping branches apart by sharing the move', () => {
    const doc = bake(
      `${edges([0, 1], [0, 2])}${root(200, 150)}${branch(1, 320, 150)}${branch(2, 330, 160)}`,
      attributes,
    );
    const a = placed(doc, 1);
    const b = placed(doc, 2);
    const apartX = Math.abs(a.x - b.x) >= 2 * 46;
    const apartY = Math.abs(a.y - b.y) >= 2 * 24;
    expect(apartX || apartY).toBe(true);
  });

  it('leaves a map with no overlap, and its connectors, exactly as laid out', () => {
    const doc = bake(`${edges([0, 1])}${root(100, 150)}${branch(1, 300, 150)}`, attributes);
    expect(placed(doc, 1)).toEqual({ x: 300, y: 150 });
    expect(doc.querySelector('#m-edge_0_1')?.getAttribute('d')).toBe('M0,0C1,1,2,2,3,3');
  });

  // Mermaid 11 draws [square] mind map nodes as a rect centred on the node, not a node-bkg path.
  const rectNode = (index: number, x: number, y: number, halfWidth = 80, halfHeight = 40) =>
    `<g class="node mindmap-node section-0" id="m-node_${index}" transform="translate(${x}, ${y})"><rect class="basic label-container" x="${-halfWidth}" y="${-halfHeight}" width="${2 * halfWidth}" height="${2 * halfHeight}"/><g class="label" transform="translate(0, -10)"><text>Label</text></g></g>`;

  function overlappingPairs(doc: Document, sizes: Map<number, [number, number]>): number[][] {
    const placedBoxes = [...sizes].map(([index, [halfWidth, halfHeight]]) => ({
      index,
      ...placed(doc, index),
      halfWidth,
      halfHeight,
    }));
    const pairs: number[][] = [];
    for (let i = 0; i < placedBoxes.length; i += 1) {
      for (let j = i + 1; j < placedBoxes.length; j += 1) {
        const a = placedBoxes[i]!;
        const b = placedBoxes[j]!;
        if (
          Math.abs(a.x - b.x) < a.halfWidth + b.halfWidth &&
          Math.abs(a.y - b.y) < a.halfHeight + b.halfHeight
        ) {
          pairs.push([a.index, b.index]);
        }
      }
    }
    return pairs;
  }

  it('separates the rect nodes mermaid 11 draws, which the pass used to skip', () => {
    const doc = bake(
      `${edges([0, 1], [0, 2])}${root(200, 150, 42)}${rectNode(1, 300, 150)}${rectNode(2, 330, 190)}`,
      attributes,
    );
    expect(placed(doc, 0)).toEqual({ x: 200, y: 150 });
    const sizes = new Map<number, [number, number]>([
      [0, [48, 48]],
      [1, [80, 40]],
      [2, [80, 40]],
    ]);
    expect(overlappingPairs(doc, sizes)).toEqual([]);
  });

  it('reads hexagon and bang outlines, including the offset mermaid draws them at', () => {
    const hexagon =
      '<g class="node mindmap-node section-1" id="m-node_1" transform="translate(200, 100)"><polygon class="label-container" points="10,0 90,0 100,-20 90,-40 10,-40 0,-20" transform="translate(-50,20)"/></g>';
    const bang =
      '<g class="node mindmap-node section-2" id="m-node_2" transform="translate(230, 110)"><path class="basic label-container" d="M0 0 a15,15 1 0,0 25,-4 a15,15 1 0,0 25,0 a15,15 1 0,0 25,0 a15,15 1 0,0 25,4 a15,15 1 0,0 0,40 a15,15 1 0,0 -100,0 H0 V0 Z" transform="translate(-50, -20)"/></g>';
    const doc = bake(`${hexagon}${bang}`, attributes);
    const a = placed(doc, 1);
    const b = placed(doc, 2);
    const clearX = Math.abs(a.x - b.x) >= 50 + 50;
    const clearY = Math.abs(a.y - b.y) >= 20 + 20;
    expect(clearX || clearY).toBe(true);
  });

  it('separates nodes stacked on the same spot', () => {
    const doc = bake(
      `${root(200, 150, 30)}${rectNode(1, 200, 150, 40, 20)}${rectNode(2, 200, 150, 40, 20)}${rectNode(3, 200, 150, 40, 20)}`,
      attributes,
    );
    const sizes = new Map<number, [number, number]>([
      [0, [36, 36]],
      [1, [40, 20]],
      [2, [40, 20]],
      [3, [40, 20]],
    ]);
    expect(overlappingPairs(doc, sizes)).toEqual([]);
  });

  it('leaves no node covering another on a crowded map', () => {
    let seed = 7;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const sizes = new Map<number, [number, number]>([[0, [48, 48]]]);
    let nodes = root(400, 300, 42);
    for (let index = 1; index <= 60; index += 1) {
      const halfWidth = 30 + Math.round(random() * 60);
      const halfHeight = 15 + Math.round(random() * 35);
      sizes.set(index, [halfWidth, halfHeight]);
      nodes += rectNode(
        index,
        400 + Math.round((random() - 0.5) * 300),
        300 + Math.round((random() - 0.5) * 200),
        halfWidth,
        halfHeight,
      );
    }
    const doc = bake(nodes, 'viewBox="0 0 800 600" width="100%"');
    expect(placed(doc, 0)).toEqual({ x: 400, y: 300 });
    expect(overlappingPairs(doc, sizes)).toEqual([]);
  });
});

describe('mind map levels', () => {
  const node = (index: number, section: string, shape = '<path class="node-bkg" d="M0 0Z"/>') =>
    `<g class="node mindmap-node ${section}" id="m-node_${index}">${shape}</g>`;
  const edge = (from: number, to: number) => `<path id="m-edge_${from}_${to}" d="M0,0L1,1"/>`;

  it('marks the branches that leave the centre and the leaves beyond them', () => {
    const doc = bake(
      `<g class="edgePaths">${edge(0, 1)}${edge(0, 2)}${edge(1, 3)}${edge(3, 4)}</g>` +
        node(0, 'section-root', '<circle r="30"/>') +
        node(1, 'section-0') +
        node(2, 'section-1') +
        node(3, 'section-0') +
        node(4, 'section-0'),
    );
    const classes = (index: number) =>
      [...(doc.querySelector(`#m-node_${index}`)?.classList ?? [])].filter((name) =>
        name.startsWith('level-'),
      );

    expect(classes(0)).toEqual([]);
    expect(classes(1)).toEqual(['level-branch']);
    expect(classes(2)).toEqual(['level-branch']);
    expect(classes(3)).toEqual(['level-leaf']);
    expect(classes(4)).toEqual(['level-leaf']);
  });

  it('marks nothing when the connectors do not say how the nodes join', () => {
    const doc = bake(node(0, 'section-root', '<circle r="30"/>') + node(1, 'section-0'));

    expect(doc.querySelector('[class*="level-"]')).toBeNull();
  });
});
