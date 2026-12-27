'use client';

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
  Switch,
  useUiTranslation,
} from '@agiworkforce/ui';

/** The word after the title of a chat that is not kept; it opens what that means. */
export function TemporaryChatState({
  personalized,
  onPersonalizedChange,
}: {
  personalized: boolean;
  onPersonalizedChange: (personalized: boolean) => void;
}) {
  const { t } = useUiTranslation('chat');
  const note = t(
    'header.temporaryChatRetentionNote',
    'Not saved to your history, search or memory.',
  );
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          title={note}
          className="h-8 shrink-0 rounded-md px-2 text-[13px] text-[var(--chat-text-muted)] transition-colors hover:bg-[var(--chat-surface-hover)] hover:text-[var(--chat-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] data-[state=open]:bg-[var(--chat-surface-hover)] motion-reduce:transition-none"
        >
          {t('header.temporary', 'Temporary')}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label={t('header.temporaryChat', 'Temporary chat')}
        className="w-[320px] max-w-[calc(100vw-16px)] rounded-lg p-4 text-[14px] leading-5"
      >
        <p>{note}</p>
        <label className="mt-3 flex items-start justify-between gap-4">
          <span>
            {t('header.temporaryChatPersonalized', 'Personalized')}
            <span className="mt-0.5 block text-[13px] text-[var(--chat-text-muted)]">
              {t(
                'header.temporaryChatPersonalizationHint',
                'Personalized uses your profile, instructions and response style.',
              )}
            </span>
          </span>
          <Switch checked={personalized} onCheckedChange={onPersonalizedChange} />
        </label>
      </PopoverContent>
    </Popover>
  );
}
