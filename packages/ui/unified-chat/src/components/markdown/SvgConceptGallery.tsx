import { useState } from 'react';

import { sanitizeSvg } from '../../lib/sanitize-svg';
import { fitSvgToFrame } from './svgGallery';

const FRAME_MAX_HEIGHT_REM = 28;

function frameDocument(svg: string): string {
  return `<!DOCTYPE html><html><head><style>html,body{margin:0;height:100%;background:transparent}svg{display:block;width:100%;height:100%}</style></head><body>${svg}</body></html>`;
}

export function SvgConceptGallery({ slides }: { slides: readonly string[] }) {
  const [index, setIndex] = useState(0);
  const drawable = slides.map((slide) => sanitizeSvg(slide)).filter((slide) => slide.length > 0);
  if (drawable.length === 0) {
    return (
      <pre
        className="my-4 overflow-auto rounded-lg border border-[var(--chat-border)] bg-[var(--chat-code-bg)] p-3 text-xs"
        data-testid="svg-concept-source"
      >
        <code>{slides.join('\n\n')}</code>
      </pre>
    );
  }
  const current = Math.min(index, drawable.length - 1);
  const fitted = fitSvgToFrame(drawable[current] ?? '');

  return (
    <section className="my-4" data-testid="svg-concept-gallery" aria-label="Design concepts">
      <iframe
        sandbox=""
        srcDoc={frameDocument(fitted.svg)}
        title={`Concept ${current + 1} of ${drawable.length}`}
        className="mx-auto block rounded-lg border border-[var(--chat-border)] bg-[var(--chat-code-bg)]"
        style={{
          aspectRatio: String(fitted.aspect),
          width: `min(100%, ${FRAME_MAX_HEIGHT_REM * fitted.aspect}rem)`,
        }}
      />
      {drawable.length > 1 ? (
        <div className="mt-2 flex items-center justify-between gap-2">
          <button
            type="button"
            className="min-h-11 rounded-md px-3 text-sm"
            onClick={() => setIndex((value) => Math.max(0, value - 1))}
            disabled={current === 0}
          >
            Prev
          </button>
          <span className="text-sm tabular-nums">
            {current + 1} / {drawable.length}
          </span>
          <button
            type="button"
            className="min-h-11 rounded-md px-3 text-sm"
            onClick={() => setIndex((value) => Math.min(drawable.length - 1, value + 1))}
            disabled={current === drawable.length - 1}
          >
            Next
          </button>
        </div>
      ) : null}
    </section>
  );
}
