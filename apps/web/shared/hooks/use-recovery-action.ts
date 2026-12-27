'use client';

import { isMissingPagePartError } from '@agiworkforce/utils';
import { useUiTranslation } from '@agiworkforce/ui/i18n';

/** What an error screen's main button does: try again, or reload when only a reload can work. */
export function useRecoveryAction(
  error: Error,
  retry: () => void,
): { label: string; recover: () => void } {
  const { t } = useUiTranslation('errors');
  return isMissingPagePartError(error)
    ? { label: t('boundary.reload', 'Reload page'), recover: () => window.location.reload() }
    : { label: t('boundary.tryAgain', 'Try again'), recover: retry };
}
