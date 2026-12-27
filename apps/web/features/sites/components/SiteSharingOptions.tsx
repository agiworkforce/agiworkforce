'use client';

import { cn } from '@shared/lib/utils';
import { Label, RadioGroup, RadioGroupItem } from '@agiworkforce/ui';
import { SITE_VISIBILITY_DESCRIPTIONS } from '../lib/site-format';
import type { SiteVisibility } from '../services/sites-service';

const OPTION_LABELS: Record<SiteVisibility, string> = {
  public: 'Anyone with the link',
  organization: 'Your workspace',
  invited: 'Only people you invite',
};

export function SiteSharingOptions({
  idPrefix,
  value,
  workspace,
  disabled,
  onChange,
}: {
  idPrefix: string;
  value: SiteVisibility;
  workspace: { memberCount: number } | null;
  disabled?: boolean;
  onChange: (next: SiteVisibility) => void;
}) {
  const options: SiteVisibility[] = ['public', 'organization', 'invited'];
  return (
    <RadioGroup
      value={value}
      onValueChange={(next) =>
        onChange(next === 'organization' || next === 'invited' ? next : 'public')
      }
      disabled={disabled}
      aria-label="Who can open this site"
      className="grid gap-2"
    >
      {options.map((option) => {
        const unavailable = option === 'organization' && !workspace && value !== 'organization';
        return (
          <Label
            key={option}
            htmlFor={`${idPrefix}-${option}`}
            className="flex cursor-pointer items-start gap-3 rounded-lg border border-[var(--chat-border)] px-3 py-3 has-[:disabled]:cursor-not-allowed"
          >
            <RadioGroupItem
              id={`${idPrefix}-${option}`}
              value={option}
              disabled={unavailable}
              className="mt-0.5"
            />
            <span className="flex flex-col gap-0.5">
              <span
                className={cn(
                  'text-sm font-medium',
                  unavailable ? 'text-[var(--chat-text-muted)]' : 'text-[var(--chat-text-primary)]',
                )}
              >
                {OPTION_LABELS[option]}
              </span>
              <span className="text-xs text-[var(--chat-text-secondary)]">
                {unavailable
                  ? 'Join or create a workspace to share with its members only.'
                  : SITE_VISIBILITY_DESCRIPTIONS[option]}
              </span>
            </span>
          </Label>
        );
      })}
    </RadioGroup>
  );
}
