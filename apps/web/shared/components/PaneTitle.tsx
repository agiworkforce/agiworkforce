import type { ComponentPropsWithoutRef } from 'react';
import { PAGE_TITLE_CLASS } from '@agiworkforce/ui';
import { cn } from '@shared/lib/utils';

export const PANE_TITLE_CLASS = 'text-h1 font-medium text-foreground';

export function PageTitle({ className, ...props }: ComponentPropsWithoutRef<'h1'>) {
  return <h1 className={cn(PAGE_TITLE_CLASS, className)} {...props} />;
}

export function PaneTitle({ className, ...props }: ComponentPropsWithoutRef<'h1'>) {
  return <h1 className={cn(PANE_TITLE_CLASS, className)} {...props} />;
}
