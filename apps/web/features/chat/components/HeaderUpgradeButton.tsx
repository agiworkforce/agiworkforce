'use client';

import { useTranslation } from 'react-i18next';

export function HeaderUpgradeButton({ onClick, testId }: { onClick: () => void; testId: string }) {
  const { t } = useTranslation('common');
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-8 items-center rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      data-testid={testId}
    >
      {t('navUpgrade')}
    </button>
  );
}
