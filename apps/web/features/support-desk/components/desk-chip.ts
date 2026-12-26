const CHIP_CLASS =
  'min-h-8 rounded-full border px-3 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

export function chip(active: boolean): string {
  return `${CHIP_CLASS} ${
    active
      ? 'border-foreground bg-foreground text-background'
      : 'border-border text-muted-foreground hover:text-foreground'
  }`;
}
