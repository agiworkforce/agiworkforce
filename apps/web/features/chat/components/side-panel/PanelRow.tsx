import type { ReactNode } from 'react';
import type { Icon } from '@agiworkforce/icons';
import { cn } from '@shared/lib/utils';

export const PANEL_ROW_CLASS =
  'flex h-8 w-full min-w-0 items-center gap-2.5 rounded-md px-2 text-start text-[14px] text-[var(--chat-text-primary)] transition-colors hover:bg-[var(--chat-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--chat-focus-ring)] motion-reduce:transition-none pointer-coarse:min-h-11';

export function PanelRow({
  icon: Glyph,
  label,
  hint,
  onClick,
}: {
  icon: Icon;
  label: string;
  hint?: ReactNode;
  onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick} className={PANEL_ROW_CLASS}>
      <Glyph className="h-4 w-4 shrink-0 text-[var(--chat-text-muted)]" aria-hidden="true" />
      <span className="fade-end min-w-0 flex-1">{label}</span>
      {hint ? (
        <span className="shrink-0 text-[13px] text-[var(--chat-text-muted)] pointer-coarse:hidden">
          {hint}
        </span>
      ) : null}
    </button>
  );
}

export function PanelHeading({ children }: { children: ReactNode }) {
  return (
    <h3 className="px-2 pb-1 pt-6 text-[13px] font-[550] leading-5 text-[var(--chat-text-primary)]">
      {children}
    </h3>
  );
}

/** The second row of a tab, drawn only where the tab has something to put in it. */
export function PanelToolbar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'flex h-10 shrink-0 items-center gap-1 border-b border-[var(--chat-border)] ps-3 pe-2.5',
        className,
      )}
    >
      {children}
    </div>
  );
}
