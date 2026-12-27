'use client';

import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../cn';
import { AgiMark } from '../AgiMark';

const spinnerVariants = cva('inline-flex shrink-0 items-center justify-center', {
  variants: {
    size: {
      sm: 'h-4 w-4',
      default: 'h-6 w-6',
      lg: 'h-8 w-8',
      xl: 'h-12 w-12',
    },
  },
  defaultVariants: {
    size: 'default',
  },
});

export interface SpinnerProps
  extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof spinnerVariants> {}

function Spinner({ className, size, ...props }: SpinnerProps) {
  return (
    <span role="status" className={cn(spinnerVariants({ size }), className)} {...props}>
      <AgiMark spinning style={{ width: '100%', height: '100%' }} />
      <span className="sr-only">Loading...</span>
    </span>
  );
}

export { Spinner, spinnerVariants };
