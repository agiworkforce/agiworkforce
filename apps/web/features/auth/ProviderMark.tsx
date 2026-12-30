import { agiProviderMarks, type AgiProviderMarkPath } from '@agiworkforce/design-tokens';

import { AUTH_PROVIDER_ICON_SIZE } from './authStyles';
import type { AuthProviderId } from './authContract';

const FILL: Readonly<Record<AgiProviderMarkPath['fill'], string>> = {
  googleBlue: 'var(--brand-google-blue)',
  googleGreen: 'var(--brand-google-green)',
  googleYellow: 'var(--brand-google-yellow)',
  googleRed: 'var(--brand-google-red)',
  microsoftRed: 'var(--brand-microsoft-red)',
  microsoftGreen: 'var(--brand-microsoft-green)',
  microsoftBlue: 'var(--brand-microsoft-blue)',
  microsoftYellow: 'var(--brand-microsoft-yellow)',
  ink: 'currentColor',
};

export function ProviderMark({ provider }: { provider: AuthProviderId }) {
  return (
    <svg
      width={AUTH_PROVIDER_ICON_SIZE}
      height={AUTH_PROVIDER_ICON_SIZE}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      {agiProviderMarks[provider].map(({ fill, d }) => (
        <path key={d} fill={FILL[fill]} d={d} />
      ))}
    </svg>
  );
}
