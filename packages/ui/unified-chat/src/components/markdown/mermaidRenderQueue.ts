import type { MermaidConfig, RenderResult } from 'mermaid';

import { renderMermaidInOwnedHost } from './mermaid-render';
import { mermaidConfigFor, withMeasureIn } from './mermaidLabelWidth';

interface ConfiguredMermaid {
  initialize(config: MermaidConfig): void;
  render(id: string, source: string, container?: Element): Promise<RenderResult>;
}

let queue: Promise<unknown> = Promise.resolve();

/**
 * Mermaid reads its configuration while it draws, and there is one configuration per page. A
 * diagram whose labels need a wider wrapping limit sets it before it draws, so two diagrams
 * drawing at once would see each other's limit; one at a time, each sees its own.
 */
export function renderMermaidSource(
  mermaid: ConfiguredMermaid,
  id: string,
  source: string,
  owner: HTMLElement,
): Promise<RenderResult> {
  const run = queue.then(() => {
    mermaid.initialize(withMeasureIn(owner, (measure) => mermaidConfigFor(source, measure)));
    return renderMermaidInOwnedHost(mermaid, id, source, owner);
  });
  queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}
