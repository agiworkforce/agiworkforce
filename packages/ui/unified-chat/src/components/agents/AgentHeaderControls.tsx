import { Monitor, Trash2 } from 'lucide-react';
import { useConfirmAction, useUiTranslation } from '@agiworkforce/ui';
import { cn } from '../../lib/utils';

const CONTROL_CLASS = cn(
  'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md px-3 text-sm font-medium',
  'text-muted-foreground hover:bg-muted hover:text-foreground',
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
  'pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:justify-center',
);

export interface AgentHeaderControlsProps {
  agentName: string;
  /**
   * Where the agent's computer view opens. The host owns the route, so the
   * link is a real anchor (new tab, copy link) and is absent when the agent
   * has no computer.
   */
  takeOverHref?: string;
  /** Absent when the person may not delete the agent, as for a shared one. */
  onDelete?: () => void | Promise<void>;
  className?: string;
}

export function AgentHeaderControls({
  agentName,
  takeOverHref,
  onDelete,
  className,
}: AgentHeaderControlsProps) {
  const { t } = useUiTranslation('chat');
  const { confirm, dialog } = useConfirmAction();

  if (!takeOverHref && !onDelete) return null;

  return (
    <div className={cn('flex items-center gap-1', className)}>
      {takeOverHref ? (
        <a href={takeOverHref} className={CONTROL_CLASS}>
          <Monitor aria-hidden className="h-4 w-4" />
          <span className="max-sm:sr-only">{t('agent.takeOver', 'Take over')}</span>
        </a>
      ) : null}
      {onDelete ? (
        <button
          type="button"
          className={CONTROL_CLASS}
          onClick={() =>
            confirm({
              title: t('agent.deleteTitle', 'Delete {{name}}?', { name: agentName }),
              description: t(
                'agent.deleteDescription',
                'Its memories and routines are deleted and cannot be restored. Its thread moves to Recently deleted. Finished files and chats are kept. Actions it already took in other apps cannot be undone.',
              ),
              confirmLabel: t('agent.deleteConfirm', 'Delete agent'),
              destructive: true,
              onConfirm: onDelete,
            })
          }
        >
          <Trash2 aria-hidden className="h-4 w-4" />
          <span className="max-sm:sr-only">{t('agent.delete', 'Delete')}</span>
        </button>
      ) : null}
      {dialog}
    </div>
  );
}
