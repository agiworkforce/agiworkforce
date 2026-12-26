import * as React from 'react';
import { cn } from '../cn';
import { Button } from './Button';

interface EmptyStateAction {
  label: string;
  onClick: () => void;
}

interface EmptyStateProps extends Omit<React.ComponentPropsWithoutRef<'div'>, 'title'> {
  icon?: React.ElementType;
  title: string;
  description?: React.ReactNode;
  /** One button, or a link drawn as one. */
  action?: EmptyStateAction | React.ReactElement | null | undefined;
}

/** A place with nothing in it yet: one title, one sentence, one button. */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
  ...props
}: EmptyStateProps) {
  return (
    <div
      className={cn('flex flex-col items-center justify-center px-6 py-16 text-center', className)}
      role="status"
      data-slot="empty-state"
      aria-label={title}
      {...props}
    >
      {Icon && <Icon className="mb-3 h-6 w-6 text-muted-foreground" aria-hidden="true" />}
      <p className="max-w-full break-words text-base font-medium text-foreground">{title}</p>
      {description && (
        <p className="mt-1 max-w-sm break-words text-sm text-muted-foreground">{description}</p>
      )}
      {action && (
        <div className="mt-4">
          {React.isValidElement(action) ? (
            action
          ) : (
            <Button
              className="pointer-coarse:min-h-11"
              onClick={(action as EmptyStateAction).onClick}
            >
              {(action as EmptyStateAction).label}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

export default EmptyState;
