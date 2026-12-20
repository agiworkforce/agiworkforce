'use client';

import { Toaster as Sonner, toast as sonnerToast } from 'sonner';

type SonnerProps = React.ComponentProps<typeof Sonner>;

export interface SonnerToasterProps extends Omit<SonnerProps, 'theme'> {
  theme?: SonnerProps['theme'];
}

const SonnerToaster = ({ theme = 'system', ...props }: SonnerToasterProps) => {
  return (
    <Sonner
      theme={theme}
      className="toaster group"
      toastOptions={{
        classNames: {
          // A modal dialog sets `pointer-events: none` on <body> and the toast
          // list inherits it, so without `pointer-events-auto` a toast shown
          // over a dialog cannot be closed and its action cannot be pressed.
          toast:
            'group toast pointer-events-auto group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg',
          description: 'group-[.toast]:text-muted-foreground',
          actionButton: 'group-[.toast]:bg-primary group-[.toast]:text-primary-foreground',
          cancelButton: 'group-[.toast]:bg-muted group-[.toast]:text-muted-foreground',
        },
      }}
      {...props}
    />
  );
};

export { SonnerToaster, sonnerToast };
