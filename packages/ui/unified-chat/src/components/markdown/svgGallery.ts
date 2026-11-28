const RAW_SVG_LINE_RE = /^[ \t]*<svg\b/gim;
const FENCE_RE = /```([^\n`]*)\r?\n([\s\S]*?)```/g;
const SVG_OPEN_RE = /<svg\b/gi;
const SVG_CLOSE_RE = /<\/svg>/gi;

function findSvgElements(body: string): string[] {
  const elements: string[] = [];
  let cursor = 0;
  for (;;) {
    SVG_OPEN_RE.lastIndex = cursor;
    const open = SVG_OPEN_RE.exec(body);
    if (!open) break;
    SVG_CLOSE_RE.lastIndex = open.index + open[0].length;
    const close = SVG_CLOSE_RE.exec(body);
    if (!close) break;
    cursor = close.index + close[0].length;
    elements.push(body.slice(open.index, cursor));
  }
  return elements;
}

function fenceLanguage(info: string): string {
  return info.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
}

const DEFAULT_ASPECT = 4 / 3;

function pixelLength(value: string | null): number | null {
  if (!value) return null;
  const match = /^\s*(\d*\.?\d+)(?:px)?\s*$/.exec(value);
  const parsed = match ? Number(match[1]) : Number.NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function fitSvgToFrame(svg: string): { svg: string; aspect: number } {
  try {
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const root = doc.documentElement;
    if (doc.querySelector('parsererror') || root.tagName.toLowerCase() !== 'svg') {
      return { svg, aspect: DEFAULT_ASPECT };
    }
    const box = (root.getAttribute('viewBox') ?? '')
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    let width = box.length === 4 && box[2]! > 0 && box[3]! > 0 ? box[2]! : null;
    let height = width ? box[3]! : null;
    if (!width || !height) {
      width = pixelLength(root.getAttribute('width'));
      height = pixelLength(root.getAttribute('height'));
      if (!width || !height) return { svg, aspect: DEFAULT_ASPECT };
      root.setAttribute('viewBox', `0 0 ${width} ${height}`);
    }
    root.removeAttribute('width');
    root.removeAttribute('height');
    return { svg: new XMLSerializer().serializeToString(root), aspect: width / height };
  } catch {
    return { svg, aspect: DEFAULT_ASPECT };
  }
}

/**
 * SVG fences are pictures, not a source dump. Each `<svg>` becomes one slide
 * and the fence is removed from the markdown the reader sees as code.
 */
export function extractSvgSlides(markdown: string): { slides: string[]; markdown: string } {
  const slides: string[] = [];
  const fenced = markdown.replace(FENCE_RE, (full, info: string, body: string) => {
    const language = fenceLanguage(info);
    const svgLanguage = language === 'svg' || language === 'xml' || language === '';
    if (!svgLanguage) return full;
    if (language === '' && !body.trim().startsWith('<svg')) return full;
    const found = findSvgElements(body);
    if (found.length === 0) return full;
    slides.push(...found);
    return '';
  });
  const liftRaw = (text: string): string => {
    let kept = '';
    let from = 0;
    for (;;) {
      RAW_SVG_LINE_RE.lastIndex = from;
      const open = RAW_SVG_LINE_RE.exec(text);
      if (!open) break;
      const start = open.index + open[0].lastIndexOf('<');
      SVG_CLOSE_RE.lastIndex = start;
      const close = SVG_CLOSE_RE.exec(text);
      if (!close) break;
      const end = close.index + close[0].length;
      slides.push(text.slice(start, end));
      kept += text.slice(from, open.index);
      from = end;
    }
    return kept + text.slice(from);
  };
  let next = '';
  let cursor = 0;
  for (const fence of fenced.matchAll(FENCE_RE)) {
    next += liftRaw(fenced.slice(cursor, fence.index)) + fence[0];
    cursor = fence.index + fence[0].length;
  }
  const tail = fenced.slice(cursor);
  const openFence = tail.indexOf('```');
  next +=
    openFence === -1 ? liftRaw(tail) : liftRaw(tail.slice(0, openFence)) + tail.slice(openFence);
  return { slides, markdown: next };
}
