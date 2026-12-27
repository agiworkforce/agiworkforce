import type { ReactNode } from 'react';
import { Code2, House } from '@agiworkforce/icons';
import { cn } from '../cn';
import { useUiTranslation } from '../i18n';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../primitives/Tooltip';

const TOOLTIP_DELAY_MS = 200;

export type ProductSurface = 'home' | 'code';

export interface SurfaceSwitchProps {
  current: ProductSurface;
  onHome: () => void;
  onCode: () => void;
  className?: string;
}

function Half({
  label,
  current,
  onClick,
  children,
}: {
  label: string;
  current: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={onClick}
          aria-label={label}
          aria-current={current ? 'page' : undefined}
          className={cn(
            'flex h-full w-8 items-center justify-center rounded-sm transition-colors',
            'pointer-coarse:relative pointer-coarse:min-h-0 pointer-coarse:w-11 pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-2.5',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]',
            current
              ? 'bg-[var(--chat-switch-chosen)] text-foreground'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={8}>
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

/** Home and Code, two halves of one control at the right end of the list's first row. */
export function SurfaceSwitch({ current, onHome, onCode, className }: SurfaceSwitchProps) {
  const { t } = useUiTranslation('chat');
  return (
    <TooltipProvider delayDuration={TOOLTIP_DELAY_MS}>
      <div
        role="group"
        aria-label={t('sidebar.surfaceSwitch', 'Switch between Home and Code')}
        className={cn(
          'flex h-7 shrink-0 rounded-md bg-[var(--chat-switch-ground)] p-0.5',
          className,
        )}
      >
        <Half label={t('sidebar.home', 'Home')} current={current === 'home'} onClick={onHome}>
          <House className="h-4 w-4" aria-hidden="true" />
        </Half>
        <Half label={t('sidebar.codeAction', 'Code')} current={current === 'code'} onClick={onCode}>
          <Code2 className="h-4 w-4" aria-hidden="true" />
        </Half>
      </div>
    </TooltipProvider>
  );
}
