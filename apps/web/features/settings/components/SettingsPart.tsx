'use client';

import { createContext, useContext, type ComponentPropsWithoutRef, type ReactNode } from 'react';

import { settingsPartId, type WebSettingsPart } from '../lib/web-settings-sections';

const InsidePartContext = createContext(false);

/**
 * A section's title. It is the page's h1 where the section is the page, and an
 * h2 where the section is a part of another page, so a pane has one h1 and the
 * parts below it read as its subheadings. The look is the same either way.
 */
export function SettingsSectionTitle(props: ComponentPropsWithoutRef<'h1'>) {
  const Tag = useContext(InsidePartContext) ? 'h2' : 'h1';
  return <Tag {...props} />;
}

/**
 * One part of a pane's page: a block a link scrolls to, set off from the part
 * above it by a rule. The first block of a page has nothing above it, and
 * `leading` marks the one whose title is the page's h1.
 */
export function SettingsPart({
  part,
  divided = true,
  leading = false,
  children,
}: {
  part: WebSettingsPart;
  divided?: boolean;
  leading?: boolean;
  children: ReactNode;
}) {
  return (
    <InsidePartContext.Provider value={!leading}>
      <div
        id={settingsPartId(part)}
        data-testid={settingsPartId(part)}
        className={divided ? 'border-t border-border pt-8' : undefined}
      >
        {children}
      </div>
    </InsidePartContext.Provider>
  );
}
