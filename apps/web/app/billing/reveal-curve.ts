export type Easing = (progress: number) => number;

const linear: Easing = (progress) => progress;

function cubicBezier(x1: number, y1: number, x2: number, y2: number): Easing {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sampleY = (t: number) => ((ay * t + by) * t + cy) * t;
  const slopeX = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  return (progress) => {
    if (progress <= 0) return 0;
    if (progress >= 1) return 1;
    let t = progress;
    for (let step = 0; step < 8; step += 1) {
      const error = sampleX(t) - progress;
      const slope = slopeX(t);
      if (Math.abs(error) < 1e-5 || Math.abs(slope) < 1e-6) break;
      t -= error / slope;
    }
    return sampleY(Math.min(1, Math.max(0, t)));
  };
}

const BEZIER = /cubic-bezier\(\s*([\d.-]+)\s*,\s*([\d.-]+)\s*,\s*([\d.-]+)\s*,\s*([\d.-]+)\s*\)/;

/**
 * The page's own motion curve, read from its custom property so canvas work
 * moves on the same curve as the CSS transitions around it.
 */
export function readCurve(element: Element, property: string): Easing {
  const match = BEZIER.exec(getComputedStyle(element).getPropertyValue(property));
  if (!match) return linear;
  const [x1, y1, x2, y2] = match.slice(1).map(Number) as [number, number, number, number];
  return [x1, y1, x2, y2].every(Number.isFinite) ? cubicBezier(x1, y1, x2, y2) : linear;
}

export function readDurationMs(element: Element, property: string, fallback: number): number {
  const raw = getComputedStyle(element).getPropertyValue(property).trim();
  const value = parseFloat(raw);
  if (!Number.isFinite(value)) return fallback;
  return raw.endsWith('ms') ? value : raw.endsWith('s') ? value * 1000 : fallback;
}
