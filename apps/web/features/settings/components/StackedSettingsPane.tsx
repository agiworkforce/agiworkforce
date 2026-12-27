'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Button } from '@agiworkforce/ui';
import { PANE_TITLE_CLASS } from '@shared/components/PaneTitle';

export interface StackedSettingsSection {
  /** The section's own address, such as `security`. */
  key: string;
  /** The name the section had as an entry of its own. */
  heading: string;
  content: ReactNode;
  /**
   * A section that does something when it opens, such as minting an invite
   * link, waits behind this button until the person asks for it, or addresses it
   * by name. The text is the button's label.
   */
  deferred?: string;
}

export const stackedSectionId = (key: string) => `settings-section-${key}`;
const headingId = (key: string) => `settings-heading-${key}`;

/** The longest a scroll to a target keeps correcting itself while the sections above it load. */
export const STACKED_SETTLE_MS = 15000;

function scrollColumnOf(element: HTMLElement): HTMLElement | null {
  for (let node = element.parentElement; node; node = node.parentElement) {
    const { overflowY } = window.getComputedStyle(node);
    if (overflowY === 'auto' || overflowY === 'scroll') return node;
  }
  return null;
}

/**
 * One entry that holds several former entries. Each keeps its own section
 * component, unchanged, under a heading carrying the name it had; the entry is
 * one scrolling pane, and an address that names a section scrolls to its
 * heading and leaves focus on it. A section's own title is dropped from the page
 * and from assistive technology, so the name is read once.
 */
export function StackedSettingsPane({
  sections,
  anchor,
  epoch,
}: {
  sections: readonly StackedSettingsSection[];
  /** The section to scroll to, or null for the top of the pane. */
  anchor: string | null;
  /** Changes whenever the entry is opened again, so a repeated address scrolls again. */
  epoch: number;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [asked, setAsked] = useState<ReadonlySet<string>>(() => new Set());
  const firstEpoch = useRef(epoch);

  useEffect(() => {
    if (!anchor || !sections.some((section) => section.key === anchor && section.deferred)) return;
    setAsked((previous) => (previous.has(anchor) ? previous : new Set(previous).add(anchor)));
  }, [anchor, sections]);

  const opened = useCallback(
    (section: StackedSettingsSection) =>
      section.deferred === undefined || asked.has(section.key) || section.key === anchor,
    [asked, anchor],
  );

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const column = scrollColumnOf(root);
    const moveFocus = epoch !== firstEpoch.current;

    // One target for the whole pane. An address names a section, and its
    // heading is the target. A search result names no address: the shell's reveal
    // scrolls to and focuses a control or heading in the pane, and that focused
    // element is the target. With neither, the pane belongs at its top.
    const focusedInPane = () => {
      const active = document.activeElement;
      return active instanceof HTMLElement && active !== root && root.contains(active)
        ? active
        : null;
    };
    const inView = (element: HTMLElement) => {
      if (!column) return true;
      const box = element.getBoundingClientRect();
      const view = column.getBoundingClientRect();
      return box.top >= view.top && box.bottom <= view.bottom;
    };
    const place = (first: boolean) => {
      const section = anchor ? document.getElementById(stackedSectionId(anchor)) : null;
      if (section) {
        section.scrollIntoView?.({ block: 'start' });
        return;
      }
      const revealed = first ? null : focusedInPane();
      if (revealed) {
        if (!inView(revealed)) revealed.scrollIntoView?.({ block: 'center' });
        return;
      }
      // The top of a pane cannot be pushed down by what loads above it, so it
      // is set once, before the shell reveals anything, and never corrected.
      if (first && column) column.scrollTop = 0;
    };
    place(true);
    if (moveFocus && anchor) {
      document.getElementById(headingId(anchor))?.focus({ preventScroll: true });
    }

    // The sections above the target load after it is first placed, and each
    // that grows pushes it down. Keep the same target in place as they settle,
    // until the person acts on the pane or the ceiling is reached; a slow
    // account loads for longer than any short fixed time.
    let settled = false;
    const stop = () => {
      settled = true;
    };
    const events = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;
    for (const type of events) column?.addEventListener(type, stop, { passive: true });
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            if (!settled) place(false);
          });
    observer?.observe(root);
    const timer = window.setTimeout(stop, STACKED_SETTLE_MS);
    return () => {
      stop();
      window.clearTimeout(timer);
      observer?.disconnect();
      for (const type of events) column?.removeEventListener(type, stop);
    };
  }, [anchor, epoch]);

  return (
    <div ref={rootRef} className="flex flex-col gap-10">
      {sections.map((section, index) => (
        <section
          key={section.key}
          id={stackedSectionId(section.key)}
          aria-labelledby={headingId(section.key)}
          data-stacked-section={section.key}
          className={`[&_h1]:hidden ${index > 0 ? '-scroll-mt-4 border-t border-border pt-8' : 'scroll-mt-4'}`}
        >
          <h2
            id={headingId(section.key)}
            tabIndex={-1}
            aria-label={section.heading}
            // The shell's search reveal focuses a section by its heading; a section
            // that waits behind a button opens when its heading is addressed.
            onFocus={
              section.deferred === undefined
                ? undefined
                : () => setAsked((previous) => new Set(previous).add(section.key))
            }
            // A click on the heading is not a request: it would focus a tabindex -1
            // element and so open the section. Only a programmatic focus, from the
            // search reveal or an address, may.
            onMouseDown={section.deferred === undefined ? undefined : (e) => e.preventDefault()}
            className={`mb-4 ${PANE_TITLE_CLASS} outline-none focus-visible:ring-2 focus-visible:ring-ring`}
          >
            {section.heading}
          </h2>
          {opened(section) ? (
            section.content
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAsked((previous) => new Set(previous).add(section.key))}
            >
              {section.deferred}
            </Button>
          )}
        </section>
      ))}
    </div>
  );
}
