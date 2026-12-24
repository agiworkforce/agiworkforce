import type { CSSProperties } from 'react';

/** Levels of an authored sentence: words with gaps between them, not a recording. */
export function waveLevels(count: number, seed = 0): readonly number[] {
  return Array.from({ length: count }, (_, index) => {
    const at = index + seed;
    const word = Math.max(0, Math.sin(at * 0.27) * 0.6 + Math.sin(at * 0.083 + 1.3) * 0.4 + 0.22);
    const grain = 0.45 + 0.55 * Math.abs(Math.sin(at * 1.37) * Math.cos(at * 0.53));
    return Math.round(Math.max(0.05, Math.min(1, word * grain)) * 1000) / 1000;
  });
}

export function Wave({
  count,
  seed,
  className,
}: {
  count: number;
  seed?: number;
  className?: string;
}) {
  return (
    <span className={className} aria-hidden="true">
      {waveLevels(count, seed).map((level, index) => (
        <i key={index} style={{ '--level': level, '--n': index } as CSSProperties} />
      ))}
    </span>
  );
}
