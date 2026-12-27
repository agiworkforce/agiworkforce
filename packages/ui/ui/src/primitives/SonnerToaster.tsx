'use client';

import { Toaster as Sonner, toast as sonnerToast } from 'sonner';

type SonnerProps = React.ComponentProps<typeof Sonner>;

export interface SonnerToasterProps extends Omit<SonnerProps, 'theme'> {
  theme?: SonnerProps['theme'];
}

// The library writes its colours and its font in an unlayered rule, so they are
// set where that rule reads them.
const CARD = {
  '--normal-bg': 'hsl(var(--card))',
  '--normal-border': 'hsl(var(--border))',
  '--normal-text': 'hsl(var(--card-foreground))',
  '--border-radius': 'var(--corner-surface)',
  fontFamily: 'inherit',
} as React.CSSProperties;

const FOCUS =
  'focus-visible:outline-2! focus-visible:outline-ring! focus-visible:outline-offset-2!';

const SonnerToaster = ({ theme = 'system', style, ...props }: SonnerToasterProps) => {
  return (
    <Sonner
      theme={theme}
      className="toaster group"
      style={{ ...CARD, ...style }}
      toastOptions={{
        classNames: {
          // A modal dialog sets `pointer-events: none` on <body> and the toast
          // list inherits it, so without `pointer-events-auto` a toast shown
          // over a dialog cannot be closed and its action cannot be pressed.
          toast: 'group toast pointer-events-auto',
          description: 'text-muted-foreground!',
          error: '[&_[data-icon]]:text-[color:var(--danger-text)]',
          warning: '[&_[data-icon]]:text-[color:var(--warning-text)]',
          success: '[&_[data-icon]]:text-[color:var(--success-text)]',
          actionButton: FOCUS,
          cancelButton: `bg-muted! text-foreground! ${FOCUS}`,
          // The page makes every button 40 px high for a finger; this one stays a small disc and
          // gets the room around it instead.
          closeButton: `min-h-0! after:absolute after:-inset-3 after:content-[''] ${FOCUS}`,
        },
      }}
      {...props}
    />
  );
};

export { SonnerToaster, sonnerToast };
