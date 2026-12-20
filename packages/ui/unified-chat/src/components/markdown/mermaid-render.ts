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
  markFlowchartTones(doc);
  padEdgeLabels(doc);
  centerMindmapLabels(doc);
  padMindmapNodes(doc);
  separateMindmapNodes(doc);
  markMindmapLevels(doc);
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

/**
 * The sanitiser drops the colours a diagram's own `classDef` sets, but a class a model gives a
 * node survives as a class name. These names read as one of three tones the theme colours, so a
 * branch the model marks as an escalation, an error or a resolution looks different from the
 * main path in either theme.
 */
export type FlowchartTone = 'caution' | 'danger' | 'success';

const TONE_BY_CLASS: Readonly<Record<string, FlowchartTone>> = {
  escalation: 'caution',
  escalate: 'caution',
  escalated: 'caution',
  exception: 'caution',
  warning: 'caution',
  warn: 'caution',
  error: 'danger',
  failure: 'danger',
  fail: 'danger',
  danger: 'danger',
  critical: 'danger',
  blocked: 'danger',
  success: 'success',
  resolved: 'success',
  done: 'success',
};

function toneOf(el: Element): FlowchartTone | null {
  for (const name of el.classList) {
    const tone = TONE_BY_CLASS[name.toLowerCase()];
    if (tone) return tone;
  }
  return null;
}

function markFlowchartTones(doc: Document): void {
  const toned = new Map<string, FlowchartTone>();
  for (const el of doc.querySelectorAll('g.node, g.cluster')) {
    const tone = toneOf(el);
    if (!tone) continue;
    el.classList.add(`tone-${tone}`);
    const id = FLOWCHART_NODE_ID.exec(el.getAttribute('id') ?? '')?.[1];
    if (id) toned.set(id, tone);
  }
  if (toned.size < 2) return;
  doc.querySelectorAll('g.edgePaths > path[id]').forEach((edge) => {
    const ends = EDGE_ENDS.exec(edge.getAttribute('id') ?? '')?.[1];
    if (!ends) return;
    for (const [from, tone] of toned) {
      if (!ends.startsWith(`${from}_`)) continue;
      if (toned.get(ends.slice(from.length + 1)) === tone) edge.classList.add(`tone-${tone}`);
    }
  });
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

const MINDMAP_NODE_GAP = 8;
const MINDMAP_SEPARATION_PASSES = 300;
const MINDMAP_OVERLAP_TOLERANCE = 0.01;
const TRANSLATE = /^translate\(\s*([-+\d.eE]+)[\s,]+([-+\d.eE]+)\s*\)$/;
const MINDMAP_NODE_ID = /-node_(\d+)$/;
const MINDMAP_EDGE_ENDS = /-edge_(\d+)_(\d+)$/;
const PATH_TOKEN = /[MmLlHhVvCcSsQqTtAaZz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;
const PATH_ARITY: Record<string, number> = {
  m: 2,
  l: 2,
  h: 1,
  v: 1,
  c: 6,
  s: 4,
  q: 4,
  t: 2,
  a: 7,
  z: 0,
};

interface Extent {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

interface MindmapBox extends Extent {
  el: Element;
  index: number;
  root: boolean;
  x: number;
  y: number;
  moved: boolean;
}

function emptyExtent(): Extent {
  return { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
}

function include(extent: Extent, x: number, y: number, reach = 0): void {
  extent.minX = Math.min(extent.minX, x - reach);
  extent.minY = Math.min(extent.minY, y - reach);
  extent.maxX = Math.max(extent.maxX, x + reach);
  extent.maxY = Math.max(extent.maxY, y + reach);
}

function isEmpty(extent: Extent): boolean {
  return ![extent.minX, extent.minY, extent.maxX, extent.maxY].every(Number.isFinite);
}

/**
 * Bounds a path from its end and control points; a curve stays inside the hull of its control
 * points. An arc can bulge past its chord by up to its radius (a major arc by its diameter).
 */
function pathExtent(d: string): Extent {
  const extent = emptyExtent();
  const tokens = d.match(PATH_TOKEN) ?? [];
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  let command = '';
  let i = 0;
  while (i < tokens.length) {
    const token = tokens[i] as string;
    if (/^[A-Za-z]$/.test(token)) {
      command = token;
      i += 1;
      if (command === 'z' || command === 'Z') {
        x = startX;
        y = startY;
      }
      continue;
    }
    const arity = PATH_ARITY[command.toLowerCase()];
    if (!arity) return emptyExtent();
    const args = tokens.slice(i, i + arity).map(Number);
    if (args.length < arity || !args.every(Number.isFinite)) return emptyExtent();
    i += arity;
    const relative = command === command.toLowerCase();
    const ox = relative ? x : 0;
    const oy = relative ? y : 0;
    const lower = command.toLowerCase();
    if (lower === 'h') {
      x = ox + (args[0] as number);
    } else if (lower === 'v') {
      y = oy + (args[0] as number);
    } else if (lower === 'a') {
      const [rx, ry, , largeArc, , ex, ey] = args as [
        number,
        number,
        number,
        number,
        number,
        number,
        number,
      ];
      const toX = ox + ex;
      const toY = oy + ey;
      const radius = Math.max(Math.abs(rx), Math.abs(ry), Math.hypot(toX - x, toY - y) / 2);
      const reach = largeArc ? 2 * radius : radius;
      include(extent, x, y, reach);
      include(extent, toX, toY, reach);
      x = toX;
      y = toY;
    } else {
      for (let k = 0; k < arity; k += 2) {
        include(extent, ox + (args[k] as number), oy + (args[k + 1] as number));
      }
      x = ox + (args[arity - 2] as number);
      y = oy + (args[arity - 1] as number);
    }
    include(extent, x, y);
    if (lower === 'm') {
      startX = x;
      startY = y;
      command = relative ? 'l' : 'L';
    }
  }
  return extent;
}

function shapeExtent(el: Element): Extent {
  const extent = emptyExtent();
  const n = (name: string) => Number(el.getAttribute(name) ?? 0);
  switch (el.tagName.toLowerCase()) {
    case 'rect':
      include(extent, n('x'), n('y'));
      include(extent, n('x') + n('width'), n('y') + n('height'));
      break;
    case 'circle':
      include(extent, n('cx'), n('cy'), n('r'));
      break;
    case 'ellipse':
      include(extent, n('cx') - n('rx'), n('cy') - n('ry'));
      include(extent, n('cx') + n('rx'), n('cy') + n('ry'));
      break;
    case 'line':
      include(extent, n('x1'), n('y1'));
      include(extent, n('x2'), n('y2'));
      break;
    case 'polygon':
    case 'polyline': {
      const points = (el.getAttribute('points') ?? '')
        .trim()
        .split(/[\s,]+/)
        .map(Number);
      for (let k = 0; k + 1 < points.length; k += 2) {
        include(extent, points[k] as number, points[k + 1] as number);
      }
      break;
    }
    case 'path': {
      const bounds = pathExtent(el.getAttribute('d') ?? '');
      if (!isEmpty(bounds)) {
        include(extent, bounds.minX, bounds.minY);
        include(extent, bounds.maxX, bounds.maxY);
      }
      break;
    }
    case 'g':
      for (const child of el.children) {
        const bounds = shapeExtent(child);
        if (isEmpty(bounds)) continue;
        include(extent, bounds.minX, bounds.minY);
        include(extent, bounds.maxX, bounds.maxY);
      }
      break;
  }
  if (isEmpty(extent)) return extent;
  const at = TRANSLATE.exec(el.getAttribute('transform') ?? '');
  const dx = at ? Number(at[1]) : 0;
  const dy = at ? Number(at[2]) : 0;
  return {
    minX: extent.minX + dx,
    minY: extent.minY + dy,
    maxX: extent.maxX + dx,
    maxY: extent.maxY + dy,
  };
}

/** A node's outline: every shape mermaid drew for it, whichever mind map shape that was. */
function nodeExtent(node: Element): Extent {
  const extent = emptyExtent();
  for (const child of node.children) {
    if (child.classList.contains('label')) continue;
    const bounds = shapeExtent(child);
    if (isEmpty(bounds)) continue;
    include(extent, bounds.minX, bounds.minY);
    include(extent, bounds.maxX, bounds.maxY);
  }
  return isEmpty(extent) ? { minX: 0, minY: 0, maxX: 0, maxY: 0 } : extent;
}

function readMindmapBoxes(doc: Document): MindmapBox[] {
  const boxes: MindmapBox[] = [];
  for (const node of doc.querySelectorAll('g.mindmap-node')) {
    const index = MINDMAP_NODE_ID.exec(node.getAttribute('id') ?? '')?.[1];
    const at = TRANSLATE.exec(node.getAttribute('transform') ?? '');
    if (index === undefined || !at) continue;
    const x = Number(at[1]);
    const y = Number(at[2]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    boxes.push({
      ...nodeExtent(node),
      el: node,
      index: Number(index),
      root: node.classList.contains('section-root'),
      x,
      y,
      moved: false,
    });
  }
  return boxes;
}

interface Overlap {
  /** How far b must move right (positive) or left (negative) to clear a with the gap. */
  x: number;
  y: number;
}

function overlap(a: MindmapBox, b: MindmapBox): Overlap | null {
  const right = a.x + a.maxX + MINDMAP_NODE_GAP - (b.x + b.minX);
  const left = b.x + b.maxX + MINDMAP_NODE_GAP - (a.x + a.minX);
  const down = a.y + a.maxY + MINDMAP_NODE_GAP - (b.y + b.minY);
  const up = b.y + b.maxY + MINDMAP_NODE_GAP - (a.y + a.minY);
  if (Math.min(right, left, down, up) <= MINDMAP_OVERLAP_TOLERANCE) return null;
  const bIsRight = b.x + (b.minX + b.maxX) / 2 >= a.x + (a.minX + a.maxX) / 2;
  const bIsBelow = b.y + (b.minY + b.maxY) / 2 >= a.y + (a.minY + a.maxY) / 2;
  return { x: bIsRight ? right : -left, y: bIsBelow ? down : -up };
}

/** Moves each overlapping pair apart along the axis that needs the shorter move; the centre stays. */
function relaxOverlaps(boxes: MindmapBox[]): boolean {
  for (let pass = 0; pass < MINDMAP_SEPARATION_PASSES; pass += 1) {
    let changed = false;
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        const a = boxes[i] as MindmapBox;
        const b = boxes[j] as MindmapBox;
        const push = overlap(a, b);
        if (!push) continue;
        const shareA = a.root ? 0 : b.root ? 1 : 0.5;
        if (Math.abs(push.x) < Math.abs(push.y)) {
          a.x -= push.x * shareA;
          b.x += push.x * (1 - shareA);
        } else {
          a.y -= push.y * shareA;
          b.y += push.y * (1 - shareA);
        }
        a.moved ||= shareA > 0;
        b.moved ||= shareA < 1;
        changed = true;
      }
    }
    if (!changed) return true;
  }
  return false;
}

/**
 * Pairwise pushes can chase each other on a crowded map. Spreading every node out from the
 * centre by one factor grows every distance, so it clears whatever pairs are left without
 * creating new ones.
 */
function spreadFromCentre(boxes: MindmapBox[]): void {
  const centre = boxes.find((box) => box.root) ?? (boxes[0] as MindmapBox);
  const originX = centre.x;
  const originY = centre.y;
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const a = boxes[i] as MindmapBox;
      const b = boxes[j] as MindmapBox;
      if (
        Math.abs(a.x - b.x) < MINDMAP_OVERLAP_TOLERANCE &&
        Math.abs(a.y - b.y) < MINDMAP_OVERLAP_TOLERANCE
      ) {
        const mover = b === centre ? a : b;
        mover.x += (mover === b ? 1 : -1) * (a.maxX - b.minX + MINDMAP_NODE_GAP);
        mover.moved = true;
      }
    }
  }
  let factor = 1;
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const a = boxes[i] as MindmapBox;
      const b = boxes[j] as MindmapBox;
      if (!overlap(a, b)) continue;
      const need = (span: number, distance: number) =>
        Math.abs(distance) < MINDMAP_OVERLAP_TOLERANCE ? Infinity : span / Math.abs(distance);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const spanX =
        dx >= 0 ? a.maxX - b.minX + MINDMAP_NODE_GAP : b.maxX - a.minX + MINDMAP_NODE_GAP;
      const spanY =
        dy >= 0 ? a.maxY - b.minY + MINDMAP_NODE_GAP : b.maxY - a.minY + MINDMAP_NODE_GAP;
      factor = Math.max(
        factor,
        Math.min(need(spanX, dx), need(spanY, dy)) + MINDMAP_OVERLAP_TOLERANCE,
      );
    }
  }
  if (!Number.isFinite(factor) || factor <= 1) return;
  for (const box of boxes) {
    if (box === centre) continue;
    box.x = originX + (box.x - originX) * factor;
    box.y = originY + (box.y - originY) * factor;
    box.moved = true;
  }
}

/** Mermaid's force layout can leave neighbouring nodes, or a branch and the centre, overlapping. */
function separateMindmapBoxes(boxes: MindmapBox[]): void {
  if (!relaxOverlaps(boxes)) spreadFromCentre(boxes);
}

function separateMindmapNodes(doc: Document): void {
  const boxes = readMindmapBoxes(doc);
  if (boxes.length < 2) return;
  separateMindmapBoxes(boxes);
  const moved = boxes.filter((box) => box.moved);
  if (moved.length === 0) return;

  const byIndex = new Map(boxes.map((box) => [box.index, box]));
  for (const box of moved) box.el.setAttribute('transform', `translate(${box.x}, ${box.y})`);
  doc.querySelectorAll('g.edgePaths > path[id]').forEach((edge) => {
    const ends = MINDMAP_EDGE_ENDS.exec(edge.getAttribute('id') ?? '');
    const from = ends?.[1] === undefined ? undefined : byIndex.get(Number(ends[1]));
    const to = ends?.[2] === undefined ? undefined : byIndex.get(Number(ends[2]));
    if (!from || !to || !(from.moved || to.moved)) return;
    edge.setAttribute('d', `M${from.x},${from.y}L${to.x},${to.y}`);
  });
  growViewBoxToInclude(
    doc.documentElement,
    Math.min(...boxes.map((box) => box.x + box.minX)),
    Math.min(...boxes.map((box) => box.y + box.minY)),
    Math.max(...boxes.map((box) => box.x + box.maxX)),
    Math.max(...boxes.map((box) => box.y + box.maxY)),
  );
}

/**
 * A mind map reads by level: the centre, the branches that leave it and the leaves beyond. The
 * levels are found from the connectors, which name the two nodes they join, so the theme can
 * colour each level without the colours of a branch depending on how many branches there are.
 */
function markMindmapLevels(doc: Document): void {
  const nodes = [...doc.querySelectorAll('g.mindmap-node')];
  const root = nodes.find((node) => node.classList.contains('section-root'));
  const rootIndex = root ? MINDMAP_NODE_ID.exec(root.getAttribute('id') ?? '')?.[1] : undefined;
  if (rootIndex === undefined) return;
  const next = new Map<string, string[]>();
  doc.querySelectorAll('g.edgePaths > path[id]').forEach((edge) => {
    const ends = MINDMAP_EDGE_ENDS.exec(edge.getAttribute('id') ?? '');
    if (!ends?.[1] || !ends[2]) return;
    next.set(ends[1], [...(next.get(ends[1]) ?? []), ends[2]]);
  });
  const level = new Map<string, number>([[rootIndex, 0]]);
  const queue = [rootIndex];
  for (let head = 0; head < queue.length; head += 1) {
    const from = queue[head] as string;
    for (const to of next.get(from) ?? []) {
      if (level.has(to)) continue;
      level.set(to, (level.get(from) as number) + 1);
      queue.push(to);
    }
  }
  for (const node of nodes) {
    const depth = level.get(MINDMAP_NODE_ID.exec(node.getAttribute('id') ?? '')?.[1] ?? '');
    if (depth === 1) node.classList.add('level-branch');
    else if (depth !== undefined && depth > 1) node.classList.add('level-leaf');
  }
}

function growViewBoxToInclude(
  root: Element,
  left: number,
  top: number,
  right: number,
  bottom: number,
): void {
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
  const nextMinX = Math.min(minX, left);
  const nextMinY = Math.min(minY, top);
  const nextMaxX = Math.max(minX + width, right);
  const nextMaxY = Math.max(minY + height, bottom);
  root.setAttribute(
    'viewBox',
    `${nextMinX} ${nextMinY} ${nextMaxX - nextMinX} ${nextMaxY - nextMinY}`,
  );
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
