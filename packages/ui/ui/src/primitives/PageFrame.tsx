import * as React from 'react';
import { cn } from '../cn';

/** Every main page of the app: one width, one top space, one title at the same place. */
export const PAGE_FRAME_CLASS =
  'mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 pb-12 pt-6 text-foreground sm:px-6 md:pt-12';

/** A name of one long word breaks at the edge of the page; no other title breaks inside a word. */
export const PAGE_TITLE_CLASS =
  'max-w-full wrap-break-word text-display font-medium text-foreground';

/** The way back stands in the top space, so the title keeps its place. */
export const PAGE_BACK_CLASS =
  '-mb-4 flex h-8 w-fit items-center gap-1 rounded-md text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:-mt-10 pointer-coarse:h-11 pointer-coarse:md:-mt-13';

export function PageFrame({ className, ...props }: React.ComponentPropsWithoutRef<'div'>) {
  return <div data-page-frame="" className={cn(PAGE_FRAME_CLASS, className)} {...props} />;
}

export interface PageHeaderProps {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}

export function PageHeader({ title, description, actions }: PageHeaderProps) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
      <div className="flex min-w-0 flex-col gap-1">
        <h1 className={PAGE_TITLE_CLASS}>{title}</h1>
        {description ? (
          <p className="max-w-2xl text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}
