'use client';

import { useTranslation } from 'react-i18next';
import { Sparkles } from '@agiworkforce/icons';

export function HeaderUpgradeButton({ onClick, testId }: { onClick: () => void; testId: string }) {
  const { t } = useTranslation('common');
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary px-3 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      data-testid={testId}
    >
      <Sparkles className="h-4 w-4" aria-hidden="true" />
      {t('navUpgrade')}
    </button>
  );
}
