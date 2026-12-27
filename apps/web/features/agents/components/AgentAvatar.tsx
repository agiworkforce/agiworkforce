import { resolveProjectAccentHex, resolveProjectIcon } from '@agiworkforce/ui';

const FRAME = {
  sm: 'flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-muted',
  md: 'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted',
  lg: 'flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-border bg-muted',
} as const;

export function AgentAvatar({
  icon,
  accentColor,
  size = 'md',
}: {
  icon: string;
  accentColor?: string;
  size?: keyof typeof FRAME;
}) {
  const Icon = resolveProjectIcon(icon);
  return (
    <span
      aria-hidden="true"
      className={FRAME[size]}
      style={{
        color: accentColor ? resolveProjectAccentHex(accentColor) : 'var(--chat-text-secondary)',
      }}
    >
      <Icon className={size === 'lg' ? 'h-6 w-6' : 'h-4 w-4'} />
    </span>
  );
}
