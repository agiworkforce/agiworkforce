import { translateUi } from '@agiworkforce/ui';
import { UNSENT_WORK_KEPT_DAYS } from '@agiworkforce/cloud-contracts/account-security';
import { hasKeptUnsentWork } from '@shared/stores/kept-unsent-work';

/** Said beside "your session ended", only when something was in fact kept. */
export function keptUnsentWorkSentence(): string | null {
  if (!hasKeptUnsentWork()) return null;
  return translateUi(
    'auth',
    'unsentWorkKept',
    'Anything you had not sent stays on this device for {{days}} days, or until another account signs in here.',
    { days: UNSENT_WORK_KEPT_DAYS },
  );
}
