'use client';

import type { ReactNode } from 'react';
import { Button, SheetClose, useUiTranslation } from '@agiworkforce/ui';
import { X } from 'lucide-react';

import { cn } from '@shared/lib/utils';

/** A sheet's heading with its Close at the end of the line, in either reading direction. */
export function CouncilSheetHeader({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const { t } = useUiTranslation('chat');
  return (
    <div className={cn('flex shrink-0 items-start gap-2 pe-2 pt-1', className)}>
      <div className="min-w-0 flex-1 pt-2">{children}</div>
      <SheetClose asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('council.setup.close', 'Close')}
          className="h-9 w-9 shrink-0 text-muted-foreground pointer-coarse:h-11 pointer-coarse:w-11"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </SheetClose>
    </div>
  );
}
