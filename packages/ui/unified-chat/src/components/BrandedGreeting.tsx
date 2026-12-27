import { useUiTranslation } from '@agiworkforce/ui';
import { cn } from '../lib/utils';

export interface BrandedGreetingProps {
  headline?: string;
  workspaceLabel?: string | null;
  onSelectWorkspace?: () => void;
  className?: string;
}

export function BrandedGreeting({
  headline,
  workspaceLabel = null,
  onSelectWorkspace,
  className,
}: BrandedGreetingProps) {
  const { t } = useUiTranslation('chat');
  const workspace = workspaceLabel?.trim() || null;

  return (
    <div
      className={cn(
        'flex w-full max-w-[760px] flex-col items-center gap-5 px-4 text-center',
        className,
      )}
    >
      <h1
        className="text-2xl font-medium leading-[1.25] text-balance sm:text-[28px] sm:leading-[1.215]"
        style={{
          color: 'var(--chat-text-primary)',
          fontFamily: 'var(--chat-font-greeting)',
        }}
        aria-label={workspace ? `What should we build in ${workspace}?` : undefined}
      >
        {workspace ? (
          <>
            What should we build in{' '}
            {onSelectWorkspace ? (
              <button
                type="button"
                onClick={onSelectWorkspace}
                className="rounded-sm underline decoration-[var(--chat-text-muted)] underline-offset-4 transition-colors hover:text-[var(--chat-accent-primary-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)]"
                aria-label={`Change workspace from ${workspace}`}
              >
                {workspace}
              </button>
            ) : (
              <span className="underline decoration-[var(--chat-text-muted)] underline-offset-4">
                {workspace}
              </span>
            )}
            ?
          </>
        ) : (
          (headline ?? t('start.heading', 'What do you want to get done?'))
        )}
      </h1>
    </div>
  );
}
