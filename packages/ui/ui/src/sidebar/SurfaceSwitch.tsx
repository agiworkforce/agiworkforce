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

function Segment({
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
            'flex h-6 w-8 items-center justify-center rounded-md transition-colors pointer-coarse:h-11 pointer-coarse:w-11',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]',
            current
              ? 'bg-accent text-foreground'
              : 'text-muted-foreground hover:bg-accent hover:text-foreground',
          )}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}

/** Home and Code, at the top right of the list on both sides. */
export function SurfaceSwitch({ current, onHome, onCode, className }: SurfaceSwitchProps) {
  const { t } = useUiTranslation('chat');
  return (
    <TooltipProvider delayDuration={TOOLTIP_DELAY_MS}>
      <div
        role="group"
        aria-label={t('sidebar.surfaceSwitch', 'Switch between Home and Code')}
        className={cn('flex shrink-0 items-center gap-0.5', className)}
      >
        <Segment label={t('sidebar.home', 'Home')} current={current === 'home'} onClick={onHome}>
          <House className="h-4 w-4" aria-hidden="true" />
        </Segment>
        <Segment
          label={t('sidebar.codeAction', 'Code')}
          current={current === 'code'}
          onClick={onCode}
        >
          <Code2 className="h-4 w-4" aria-hidden="true" />
        </Segment>
      </div>
    </TooltipProvider>
  );
}
