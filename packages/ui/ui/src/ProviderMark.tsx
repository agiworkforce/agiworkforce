import { PROVIDER_MARK_VIEWBOX, providerMarkPath } from './provider-mark-paths';

export function hasProviderMark(providerKey: string | undefined | null): boolean {
  return providerMarkPath(providerKey) !== undefined;
}

export function ProviderMark({
  providerKey,
  size = 14,
}: {
  providerKey: string | undefined | null;
  size?: number;
}) {
  const path = providerMarkPath(providerKey);
  if (!path) return null;
  return (
    <svg
      role="img"
      aria-hidden="true"
      viewBox={PROVIDER_MARK_VIEWBOX}
      width={size}
      height={size}
      fill="currentColor"
      className="shrink-0"
    >
      <path d={path} />
    </svg>
  );
}
