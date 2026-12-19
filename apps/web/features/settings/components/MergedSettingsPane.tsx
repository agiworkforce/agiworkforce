'use client';

import { useEffect, type ReactNode } from 'react';

export interface MergedSettingsBlock {
  key: string;
  label: string;
  content: ReactNode;
}

export function settingsBlockId(key: string): string {
  return `settings-block-${key}`;
}

/**
 * One rail entry that holds several sections: its own first, then each merged
 * one under a rule, headed by its own title. Opening a merged section's address
 * scrolls its block into view, so an old link still lands on what it named.
 */
export function MergedSettingsPane({
  blocks,
  focusKey,
}: {
  blocks: readonly MergedSettingsBlock[];
  focusKey: string;
}) {
  const leadKey = blocks[0]?.key;
  useEffect(() => {
    if (focusKey === leadKey) return;
    document.getElementById(settingsBlockId(focusKey))?.scrollIntoView?.({ block: 'start' });
  }, [focusKey, leadKey]);

  return (
    <div className="flex flex-col gap-10">
      {blocks.map((block, index) =>
        index === 0 ? (
          <div key={block.key} id={settingsBlockId(block.key)}>
            {block.content}
          </div>
        ) : (
          <section
            key={block.key}
            id={settingsBlockId(block.key)}
            aria-label={block.label}
            className="scroll-mt-4 border-t border-border pt-8"
          >
            {block.content}
          </section>
        ),
      )}
    </div>
  );
}
