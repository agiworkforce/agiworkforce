import type { MermaidConfig, RenderResult } from 'mermaid';

// htmlLabels would emit node text inside a foreignObject, which the SVG
// sanitizer strips - the diagram then draws as unlabelled boxes. Plain SVG
// <text> survives sanitisation and keeps HTML out of the markup entirely.
export const MERMAID_LABEL_FONT_SIZE = '14px';

export const MERMAID_CONFIG: MermaidConfig = {
  startOnLoad: false,
  securityLevel: 'strict',
  theme: 'base',
  fontFamily: 'inherit',
  htmlLabels: false,
  themeVariables: { fontSize: MERMAID_LABEL_FONT_SIZE },
  flowchart: {
    htmlLabels: false,
    useMaxWidth: true,
    curve: 'stepAfter',
    padding: 6,
    nodeSpacing: 28,
    rankSpacing: 28,
    wrappingWidth: 140,
    diagramPadding: 8,
  },
  mindmap: { padding: 0, maxNodeWidth: 104 },
  class: { htmlLabels: false },
  suppressErrorRendering: true,
};

const INLINE_TEXT_ANCHOR = /text-anchor:\s*([a-z]+)/i;

function hasCenteredNodeLabels(doc: Document): boolean {
  for (const style of doc.querySelectorAll('style')) {
    const css = style.textContent ?? '';
    let offset = 0;
    while (offset < css.length) {
      const open = css.indexOf('{', offset);
      if (open < 0) break;
      const close = css.indexOf('}', open + 1);
      if (close < 0) break;

      const selectors = css.slice(offset, open).replace(/\s+/g, ' ');
      const declarations = css.slice(open + 1, close);
      if (selectors.includes('.node .label text')) {
        const centered = declarations.split(';').some((declaration) => {
          const colon = declaration.indexOf(':');
          return (
            colon >= 0 &&
            declaration.slice(0, colon).trim() === 'text-anchor' &&
            declaration.slice(colon + 1).trim() === 'middle'
          );
        });
        if (centered) return true;
      }
      offset = close + 1;
    }
  }
  return false;
}

export function bakeDiagramPresentation(svg: string): string {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  if (doc.querySelector('parsererror')) return svg;
  doc.documentElement.setAttribute('font-size', MERMAID_LABEL_FONT_SIZE);

  doc.querySelectorAll('[style*="text-anchor"]').forEach((el) => {
    const match = INLINE_TEXT_ANCHOR.exec(el.getAttribute('style') ?? '');
    if (match?.[1]) el.setAttribute('text-anchor', match[1]);
  });

  if (hasCenteredNodeLabels(doc)) {
    doc.querySelectorAll('g.node g.label text').forEach((el) => {
      if (!el.hasAttribute('text-anchor')) el.setAttribute('text-anchor', 'middle');
    });
  }

  markFlowchartRoles(doc);
  padEdgeLabels(doc);
  centerMindmapLabels(doc);
  padMindmapNodes(doc);
  fitToNaturalSize(doc.documentElement);
  return new XMLSerializer().serializeToString(doc.documentElement);
}

const EDGE_LABEL_PADDING_X = 8;
const EDGE_LABEL_PADDING_Y = 2;
const EDGE_ENDS = /-L_(.+)_\d+$/;
const FLOWCHART_NODE_ID = /-flowchart-(.+)-\d+$/;

function isDiamond(polygon: Element): boolean {
  const points = (polygon.getAttribute('points') ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (points.length !== 8 || points.some((n) => !Number.isFinite(n))) return false;
  const xs = [points[0], points[2], points[4], points[6]] as number[];
  const ys = [points[1], points[3], points[5], points[7]] as number[];
  const midX = (Math.min(...xs) + Math.max(...xs)) / 2;
  const midY = (Math.min(...ys) + Math.max(...ys)) / 2;
  const onMidline = (i: number) =>
    Math.abs((xs[i] as number) - midX) < 0.01 || Math.abs((ys[i] as number) - midY) < 0.01;
  return [0, 1, 2, 3].every(onMidline);
}

function markFlowchartRoles(doc: Document): void {
  const nodes = [...doc.querySelectorAll('g.node')];
  const edges = [...doc.querySelectorAll('g.edgePaths > path[id]')].map((edge) => {
    const match = EDGE_ENDS.exec(edge.getAttribute('id') ?? '');
    return match?.[1] ?? '';
  });
  for (const node of nodes) {
    const polygon = node.querySelector(':scope > polygon.label-container');
    if (polygon && isDiamond(polygon)) {
      node.classList.add('node-decision');
      continue;
    }
    const id = FLOWCHART_NODE_ID.exec(node.getAttribute('id') ?? '')?.[1];
    if (!id) continue;
    const isTerminal =
      node.querySelector(':scope > g.label-container > path, :scope > circle') !== null;
    if (!isTerminal) continue;
    const outgoing = edges.some((edge) => edge.startsWith(`${id}_`));
    const incoming = edges.some((edge) => edge.endsWith(`_${id}`));
    if (outgoing && !incoming) node.classList.add('node-start');
    else if (incoming && !outgoing) node.classList.add('node-end');
  }
}

function padEdgeLabels(doc: Document): void {
  doc.querySelectorAll('.edgeLabel rect.background').forEach((rect) => {
    const width = Number(rect.getAttribute('width'));
    const height = Number(rect.getAttribute('height'));
    const x = Number(rect.getAttribute('x'));
    const y = Number(rect.getAttribute('y'));
    if (!(width > 0) || !(height > 0) || !Number.isFinite(x) || !Number.isFinite(y)) return;
    rect.setAttribute('x', String(x - EDGE_LABEL_PADDING_X));
    rect.setAttribute('y', String(y - EDGE_LABEL_PADDING_Y));
    rect.setAttribute('width', String(width + EDGE_LABEL_PADDING_X * 2));
    rect.setAttribute('height', String(height + EDGE_LABEL_PADDING_Y * 2));
  });
}

function centerMindmapLabels(doc: Document): void {
  doc.querySelectorAll('g.mindmap-node > g.label').forEach((label) => {
    const match = /^translate\(\s*(-?[\d.]+)[ ,]+(-?[\d.]+)\s*\)$/.exec(
      label.getAttribute('transform') ?? '',
    );
    if (!match) return;
    label.setAttribute('transform', `translate(0, ${match[2]})`);
    label.querySelectorAll('text, tspan').forEach((el) => el.setAttribute('text-anchor', 'middle'));
  });
}

const MINDMAP_NODE_PADDING_X = 6;
const MINDMAP_NODE_PADDING_Y = 4;
const MINDMAP_NODE_PATH =
  /^M\s*(-?[\d.]+)[\s,]+(-?[\d.]+)\s*v\s*(-?[\d.]+)\s*q\s*0\s*,\s*(-?[\d.]+)\s+(-?[\d.]+)\s*,\s*(-?[\d.]+)/;

function roundedBox(halfWidth: number, halfHeight: number, radius: number): string {
  const straightX = 2 * (halfWidth - radius);
  const straightY = 2 * (halfHeight - radius);
  return (
    `M${-halfWidth} ${halfHeight - radius}v${-straightY}q0,${-radius} ${radius},${-radius}` +
    `h${straightX}q${radius},0 ${radius},${radius}v${straightY}q0,${radius} ${-radius},${radius}` +
    `h${-straightX}q${-radius},0 ${-radius},${-radius}Z`
  );
}

function growViewBox(root: Element, x: number, y: number): void {
  const [minX, minY, width, height] = (root.getAttribute('viewBox') ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (
    minX === undefined ||
    minY === undefined ||
    width === undefined ||
    height === undefined ||
    ![minX, minY, width, height].every(Number.isFinite)
  )
    return;
  root.setAttribute('viewBox', `${minX - x} ${minY - y} ${width + 2 * x} ${height + 2 * y}`);
}

function padMindmapNodes(doc: Document): void {
  if (doc.querySelector('g.mindmap-node')) {
    growViewBox(doc.documentElement, MINDMAP_NODE_PADDING_X, MINDMAP_NODE_PADDING_Y);
  }
  doc.querySelectorAll('g.mindmap-node > path.node-bkg').forEach((path) => {
    const match = MINDMAP_NODE_PATH.exec(path.getAttribute('d') ?? '');
    if (!match) return;
    const left = Math.abs(Number(match[1]));
    const rise = Math.abs(Number(match[3]));
    const radius = Math.abs(Number(match[4]));
    if (![left, rise, radius].every(Number.isFinite) || !(left > 0)) return;
    path.setAttribute(
      'd',
      roundedBox(left + MINDMAP_NODE_PADDING_X, rise / 2 + radius + MINDMAP_NODE_PADDING_Y, radius),
    );
  });
  doc.querySelectorAll('g.mindmap-node > circle').forEach((circle) => {
    const radius = Number(circle.getAttribute('r'));
    if (radius > 0) circle.setAttribute('r', String(radius + MINDMAP_NODE_PADDING_X));
  });
}

function fitToNaturalSize(root: Element): void {
  const viewBox = (root.getAttribute('viewBox') ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  const width = viewBox[2];
  const height = viewBox[3];
  if (viewBox.length !== 4 || width === undefined || height === undefined) return;
  if (!(width > 0) || !(height > 0)) return;
  if (!/%$/.test(root.getAttribute('width') ?? '%')) return;
  root.setAttribute('width', String(Math.ceil(width)));
  root.setAttribute('height', String(Math.ceil(height)));
}

interface MermaidRenderer {
  render(id: string, source: string, container?: Element): Promise<RenderResult>;
}

export async function renderMermaidInOwnedHost(
  mermaid: MermaidRenderer,
  id: string,
  source: string,
  owner: HTMLElement,
): Promise<RenderResult> {
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  owner.append(host);
  try {
    return await mermaid.render(id, source, host);
  } finally {
    host.remove();
  }
}
