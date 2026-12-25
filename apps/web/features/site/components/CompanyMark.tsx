import type { CSSProperties } from 'react';
import {
  PROVIDER_MARK_VIEWBOX,
  providerMarkColor,
  providerMarkPath,
} from '@agiworkforce/ui/provider-marks';
import { AgiMark } from '@shared/components/agi/AgiMark';
import { PROVIDER_DISPLAY, resolveProviderDisplayId } from '@agiworkforce/types';

export const OWN_MARK = 'agi';

/**
 * The company's own logo in its own colour, always beside its name, so it is hidden from assistive
 * technology. Black logos take the ink of the page, and a company without an official mark in the
 * shared set gets its initial, never a drawing that could pass for its logo.
 */
export function CompanyMark({
  company,
  size = 16,
  className,
}: {
  company: string;
  size?: number;
  className?: string;
}) {
  if (company === OWN_MARK) return <AgiMark size={size} className={className} />;
  const known = resolveProviderDisplayId(company);
  const key = known ?? company;
  const path = providerMarkPath(key);
  if (path) {
    return (
      <svg
        className={className}
        viewBox={PROVIDER_MARK_VIEWBOX}
        width={size}
        height={size}
        fill={providerMarkColor(key) ?? 'currentColor'}
        aria-hidden="true"
      >
        <path d={path} />
      </svg>
    );
  }
  return (
    <span
      className={['s-initial', className].filter(Boolean).join(' ')}
      style={{ '--mark-size': `${size}px` } as CSSProperties}
      aria-hidden="true"
    >
      <span>{(known ? PROVIDER_DISPLAY[known].label : company).charAt(0)}</span>
    </span>
  );
}
