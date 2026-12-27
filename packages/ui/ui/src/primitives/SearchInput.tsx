'use client';

import * as React from 'react';
import { Search } from '@agiworkforce/icons';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../cn';

const searchInputVariants = cva(
  'w-full rounded-md border border-border bg-[var(--chat-input-bg)] pe-3 text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50',
  {
    variants: {
      size: {
        sm: 'h-8 ps-8 text-xs',
        default: 'h-10 ps-9 text-sm',
      },
    },
    defaultVariants: {
      size: 'default',
    },
  },
);

const ICON_POSITION = {
  sm: 'start-2.5 size-3.5',
  default: 'start-3 size-4',
} as const;

/** Under a finger the area around the field focuses it too. It lies behind the field, which keeps the caret. */
const FIELD_TOUCH_CLASS =
  "relative block pointer-coarse:before:absolute pointer-coarse:before:inset-[min(0px,calc((100%-44px)/2))] pointer-coarse:before:content-['']";

export interface SearchInputProps
  extends
    Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'>,
    VariantProps<typeof searchInputVariants> {
  'aria-label': string;
  containerClassName?: string;
  ref?: React.Ref<HTMLInputElement>;
}

function SearchInput({ className, containerClassName, size, ref, ...props }: SearchInputProps) {
  return (
    <label className={cn(FIELD_TOUCH_CLASS, containerClassName)}>
      <input
        ref={ref}
        type="search"
        className={cn('relative', searchInputVariants({ size }), className)}
        {...props}
      />
      <Search
        aria-hidden
        className={cn(
          'pointer-events-none absolute top-1/2 -translate-y-1/2 text-muted-foreground',
          ICON_POSITION[size ?? 'default'],
        )}
      />
    </label>
  );
}
SearchInput.displayName = 'SearchInput';

export { SearchInput, searchInputVariants };
