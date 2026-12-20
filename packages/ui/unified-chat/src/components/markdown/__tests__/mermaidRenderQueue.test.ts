import type { MermaidConfig, RenderResult } from 'mermaid';
import { describe, expect, it } from 'vitest';
import { MERMAID_CONFIG } from '../mermaid-render';
import { renderMermaidSource } from '../mermaidRenderQueue';

const LONG = 'flowchart TD\n  B[Auto-acknowledgment sent to customer]';
const SHORT = 'flowchart TD\n  A[Start] --> B[End]';

describe('drawing diagrams one at a time with their own wrapping width', () => {
  it('lets each diagram see its own width for the whole of its draw, however they are started', async () => {
    let current: MermaidConfig = MERMAID_CONFIG;
    const seen: Array<{ source: string; during: Array<number | undefined> }> = [];
    const mermaid = {
      initialize(config: MermaidConfig) {
        current = config;
      },
      async render(_id: string, source: string): Promise<RenderResult> {
        const during = [current.flowchart?.wrappingWidth];
        await new Promise((resolve) => setTimeout(resolve, 5));
        during.push(current.flowchart?.wrappingWidth);
        seen.push({ source, during });
        return { svg: '<svg />', diagramType: 'flowchart' } as RenderResult;
      },
    };
    const owner = document.createElement('div');

    await Promise.all([
      renderMermaidSource(mermaid, 'one', LONG, owner),
      renderMermaidSource(mermaid, 'two', SHORT, owner),
      renderMermaidSource(mermaid, 'three', LONG, owner),
    ]);

    expect(seen.map((entry) => entry.source)).toEqual([LONG, SHORT, LONG]);
    const widths = seen.map((entry) => entry.during);
    for (const during of widths) expect(new Set(during).size).toBe(1);
    expect(widths[0]![0]).toBeGreaterThan(MERMAID_CONFIG.flowchart!.wrappingWidth!);
    expect(widths[1]![0]).toBe(MERMAID_CONFIG.flowchart!.wrappingWidth);
    expect(widths[2]![0]).toBe(widths[0]![0]);
  });

  it('carries on with the next diagram when one fails to draw', async () => {
    const mermaid = {
      initialize() {},
      async render(_id: string, source: string): Promise<RenderResult> {
        if (source === 'broken') throw new Error('parse error');
        return { svg: '<svg />', diagramType: 'flowchart' } as RenderResult;
      },
    };
    const owner = document.createElement('div');

    const broken = renderMermaidSource(mermaid, 'a', 'broken', owner);
    const fine = renderMermaidSource(mermaid, 'b', SHORT, owner);

    await expect(broken).rejects.toThrow('parse error');
    await expect(fine).resolves.toMatchObject({ svg: '<svg />' });
  });
});
