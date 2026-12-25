import { Spinner } from '@agiworkforce/ui';

import { AUTH_STATUS_CLASS } from './authStyles';

export function AuthProgress({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-3 py-2" role="status" aria-live="polite">
      <Spinner size="sm" aria-hidden="true" />
      <p className={AUTH_STATUS_CLASS}>{label}</p>
    </div>
  );
}
