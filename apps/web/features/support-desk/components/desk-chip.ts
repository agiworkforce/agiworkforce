const CHIP_CLASS =
  'min-h-8 rounded-md border px-3 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

export function chip(active: boolean): string {
  return `${CHIP_CLASS} ${
    active
      ? 'border-border bg-[var(--chat-surface-selected)] text-foreground'
      : 'border-border text-muted-foreground hover:text-foreground'
  }`;
}
